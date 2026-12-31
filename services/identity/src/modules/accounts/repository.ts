import type { Actor } from '@pf/contracts';
import { appendAuditEvent, appendEvent, HttpError } from '@pf/server';
import type { SessionAuthorizer } from '@pf/server/security/types';
import type { Prisma } from '../../../generated/prisma/index.js';
import type { Database } from '../../infrastructure/prisma.js';
import type { StoredDocument } from '../documents/service.js';

const accountSelect = {
  id: true, status: true, authVersion: true, emailVerifiedAt: true, emailEncrypted: true,
  nameEncrypted: true, phoneEncrypted: true, addressEncrypted: true,
  roles: { select: { role: true }, orderBy: { role: 'asc' } },
} satisfies Prisma.UserSelect;
export type AccountRow = Prisma.UserGetPayload<{ select: typeof accountSelect }>;
type ContactPatch = Pick<Prisma.UserUpdateManyMutationInput, 'phoneEncrypted' | 'addressEncrypted'>;

const usableStatuses = ['ACTIVA', 'PENDIENTE'] as const;
const changedAccount = () => new HttpError(409, 'ACCOUNT_CHANGED', 'La cuenta cambió. Actualiza tu sesión e inténtalo de nuevo.');

export function localSessionAuthorizer(database: Database): SessionAuthorizer {
  return async ({ userId, sid, authVersion }) => {
    const session = await database.refreshSession.findFirst({
      where: { id: sid, userId, revokedAt: null, expiresAt: { gt: new Date() }, user: { authVersion, status: { in: [...usableStatuses] } } },
      select: { user: { select: { status: true, authVersion: true, roles: { select: { role: true } } } } },
    });
    if (!session) return null;
    const { user } = session;
    return { active: user.status === 'ACTIVA', status: user.status, authVersion: user.authVersion, roles: user.roles.map(({ role }) => role) };
  };
}

function publishAccountChange(tx: Prisma.TransactionClient, user: AccountRow, correlationId: string) {
  return appendEvent(tx, {
    type: 'identity.account.changed',
    source: 'identity',
    aggregateId: user.id,
    aggregateVersion: user.authVersion,
    correlationId,
    payload: { userId: user.id, status: user.status, authVersion: user.authVersion, roles: user.roles.map(({ role }) => role) },
  });
}

export function createAccount(
  database: Database, data: Prisma.UserCreateInput, document: StoredDocument, correlationId: string,
): Promise<AccountRow> {
  return database.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { ...data, documents: { create: document } }, select: accountSelect });
    await publishAccountChange(tx, user, correlationId);
    await appendAuditEvent(tx, {
      source: 'identity', actorId: user.id, resourceId: user.id, resourceType: 'User',
      action: 'ACCOUNT_REGISTERED', result: 'EXITO', correlationId,
    });
    await appendAuditEvent(tx, {
      source: 'identity', actorId: user.id, resourceId: document.id, resourceType: 'IdentityDocument',
      action: 'FILE_UPLOADED', result: 'EXITO', correlationId,
    });
    return user;
  });
}

export async function ownAccount(database: Database, actor: Actor): Promise<AccountRow> {
  const user = await database.user.findFirst({
    where: {
      id: actor.userId, authVersion: actor.authVersion, status: { in: [...usableStatuses] },
      sessions: { some: { id: actor.sid, expiresAt: { gt: new Date() }, revokedAt: null } },
    },
    select: accountSelect,
  });
  if (!user) throw changedAccount();
  return user;
}

export async function nextDocumentVersion(database: Database, userId: string): Promise<number> {
  const latest = await database.identityDocument.findFirst({ where: { userId }, orderBy: { version: 'desc' }, select: { version: true } });
  return (latest?.version ?? 0) + 1;
}

export function updateAccount(
  database: Database, actor: Actor, contact: ContactPatch, document: StoredDocument | undefined, correlationId: string,
): Promise<AccountRow> {
  return database.$transaction(async (tx) => {
    const change = await tx.user.updateMany({
      where: {
        id: actor.userId, authVersion: actor.authVersion, status: { in: [...usableStatuses] },
        ...(Object.keys(contact).length ? { emailVerifiedAt: null } : {}),
        sessions: { some: { id: actor.sid, expiresAt: { gt: new Date() }, revokedAt: null } },
      },
      data: { ...contact, ...(document ? { status: 'PENDIENTE', authVersion: { increment: 1 } } : {}) },
    });
    if (change.count !== 1) throw changedAccount();
    const user = await tx.user.findUniqueOrThrow({ where: { id: actor.userId }, select: accountSelect });
    if (Object.keys(contact).length) {
      await appendAuditEvent(tx, {
        source: 'identity', actorId: actor.userId, resourceId: actor.userId, resourceType: 'User',
        action: 'PROFILE_UPDATED', result: 'EXITO', correlationId,
      });
    }
    if (document) {
      await tx.identityDocument.create({ data: { ...document, userId: actor.userId } });
      await tx.refreshSession.updateMany({
        where: { userId: actor.userId, revokedAt: null }, data: { revokedAt: new Date() },
      });
      await publishAccountChange(tx, user, correlationId);
      await appendAuditEvent(tx, {
        source: 'identity', actorId: actor.userId, resourceId: document.id, resourceType: 'IdentityDocument',
        action: 'IDENTITY_DOCUMENT_REPLACED', result: 'EXITO', correlationId,
      });
      await appendAuditEvent(tx, {
        source: 'identity', actorId: actor.userId, resourceId: document.id, resourceType: 'IdentityDocument',
        action: 'FILE_UPLOADED', result: 'EXITO', correlationId,
      });
    }
    return user;
  });
}
