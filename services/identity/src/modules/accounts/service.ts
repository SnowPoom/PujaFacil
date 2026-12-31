import { randomUUID } from 'node:crypto';
import { userSelfSchema, type Actor, type IdentityProfilePatch, type IdentityRegistered, type UserSelf } from '@pf/contracts';
import { appendAuditEvent, HttpError } from '@pf/server';
import type { FileUpload } from '@pf/server/security/files';
import type { Database } from '../../infrastructure/prisma.js';
import type { IdentityEncryption } from '../crypto/encryption.js';
import { hashPassword } from '../crypto/password.js';
import type { IdentityAccountsConfig } from './config.js';
import { createAccount, nextDocumentVersion, ownAccount, updateAccount, type AccountRow } from './repository.js';
import type { RegistrationFields } from './schemas.js';

function userSelf(user: AccountRow, encryption: IdentityEncryption): UserSelf {
  const { id, status } = user;
  const text = (value: string, field: string) => encryption.decrypt(value, [id, field]).toString('utf8');
  try {
    return userSelfSchema.parse({
      id, status, roles: user.roles.map(({ role }) => role),
      nombreCompleto: text(user.nameEncrypted, 'name'), email: text(user.emailEncrypted, 'email'),
      ...(user.phoneEncrypted ? { telefono: text(user.phoneEncrypted, 'phone') } : {}),
      ...(user.addressEncrypted ? { direccion: text(user.addressEncrypted, 'address') } : {}),
    });
  } catch {
    throw new HttpError(503, 'IDENTITY_DATA_UNAVAILABLE', 'No se pudo recuperar la cuenta.');
  }
}

export function createAccountsService(database: Database, config: IdentityAccountsConfig) {
  async function recordRejectedDocument(
    correlationId: string, reasonCode: 'INVALID_FILE' | 'PAYLOAD_TOO_LARGE' | 'MALWARE_DETECTED', actorId?: string,
  ): Promise<void> {
    try {
      // No document row exists, so the rejection must commit independently of the account operation.
      await database.$transaction((tx) => appendAuditEvent(tx, {
        source: 'identity', resourceType: 'IdentityDocument', action: 'FILE_REJECTED', result: 'DENEGADO',
        correlationId, reasonCode, ...(actorId ? { actorId } : {}),
      }));
    } catch {
      throw new HttpError(503, 'AUDIT_UNAVAILABLE', 'No se pudo registrar el resultado de la revisión del documento.');
    }
  }

  async function stageDocument(
    userId: string, version: number, upload: FileUpload, encryption: IdentityEncryption, correlationId: string, actorId?: string,
  ) {
    try {
      return await config.documents.stage(userId, version, upload, encryption);
    } catch (error) {
      if (error instanceof HttpError) {
        const reason = error.code === 'FILE_REJECTED' ? 'MALWARE_DETECTED' : error.code;
        if (reason === 'INVALID_FILE' || reason === 'PAYLOAD_TOO_LARGE' || reason === 'MALWARE_DETECTED') {
          await recordRejectedDocument(correlationId, reason, actorId);
        }
      }
      throw error;
    }
  }

  return {
    recordRejectedDocument,
    async register(input: RegistrationFields, upload: FileUpload, correlationId: string): Promise<IdentityRegistered> {
      if (input.termsVersion !== config.termsVersion) {
        throw new HttpError(400, 'TERMS_VERSION_INVALID', 'Acepta la versión vigente de los términos de servicio.');
      }
      const encryption = config.encryption();
      const id = randomUUID();
      const passwordHash = await hashPassword(input.password);
      const document = await stageDocument(id, 1, upload, encryption, correlationId);
      try {
        await createAccount(database, {
          id, status: 'PENDIENTE', emailLookup: encryption.emailLookup(input.email), emailVerifiedAt: null,
          emailEncrypted: encryption.encrypt(input.email, [id, 'email']),
          nameEncrypted: encryption.encrypt(input.nombreCompleto, [id, 'name']),
          cedulaEncrypted: encryption.encrypt(input.cedula, [id, 'cedula']),
          ...(input.telefono ? { phoneEncrypted: encryption.encrypt(input.telefono, [id, 'phone']) } : {}),
          ...(input.direccion ? { addressEncrypted: encryption.encrypt(input.direccion, [id, 'address']) } : {}),
          passwordHash,
          termsVersion: input.termsVersion, termsAcceptedAt: new Date(),
          roles: { create: input.roles.map((role) => ({ role })) },
        }, document, correlationId);
      } catch (error) {
        await config.documents.compensate(database, document);
        if (error instanceof Error && 'code' in error && error.code === 'P2002') {
          throw new HttpError(409, 'REGISTRATION_CONFLICT', 'No se pudo registrar una cuenta nueva con esos datos.');
        }
        throw new HttpError(503, 'REGISTRATION_UNAVAILABLE', 'No se pudo completar el registro. Intenta otra vez.');
      }
      return { id, status: 'PENDIENTE' };
    },
    async profile(actor: Actor): Promise<UserSelf> {
      return userSelf(await ownAccount(database, actor), config.encryption());
    },
    async patchProfile(actor: Actor, input: IdentityProfilePatch, upload: FileUpload | undefined, correlationId: string): Promise<UserSelf> {
      const account = await ownAccount(database, actor);
      const encryption = config.encryption();
      const current = userSelf(account, encryption);
      const { telefono, direccion } = input;
      const phoneChanged = telefono !== undefined && telefono !== current.telefono;
      const addressChanged = direccion !== undefined && direccion !== current.direccion;
      if (account.emailVerifiedAt && (phoneChanged || addressChanged)) {
        throw new HttpError(409, 'CONTACT_CONFIRMATION_REQUIRED', 'Confirma el cambio de tus datos de contacto para continuar.');
      }
      if (!phoneChanged && !addressChanged && !upload) return current;
      const contact = {
        ...(phoneChanged ? { phoneEncrypted: encryption.encrypt(telefono, [actor.userId, 'phone']) } : {}),
        ...(addressChanged ? { addressEncrypted: encryption.encrypt(direccion, [actor.userId, 'address']) } : {}),
      };
      const document = upload
        ? await stageDocument(actor.userId, await nextDocumentVersion(database, actor.userId), upload, encryption, correlationId, actor.userId)
        : undefined;
      let updated: AccountRow;
      try {
        updated = await updateAccount(database, actor, contact, document, correlationId);
      } catch (error) {
        if (document) await config.documents.compensate(database, document);
        throw error;
      }
      return userSelf(updated, encryption);
    },
  };
}

export type AccountsService = ReturnType<typeof createAccountsService>;
