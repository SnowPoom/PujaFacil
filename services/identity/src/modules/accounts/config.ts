import { resolve } from 'node:path';
import { termsVersionSchema } from '@pf/contracts';
import { HttpError } from '@pf/server';
import { createIdentityEncryption, type IdentityEncryption } from '../crypto/encryption.js';
import { loadIdentityKeys } from '../crypto/keys.js';
import { createDocumentScanner } from '../documents/scanner.js';
import { createIdentityDocuments } from '../documents/service.js';
import { createDocumentStorage } from '../documents/storage.js';

export function identityAccountsConfig(env = process.env) {
  const termsVersion = termsVersionSchema.parse(env.IDENTITY_TERMS_VERSION ?? '2026-12-30');
  const root = env.IDENTITY_DOCUMENT_DIRECTORY ?? (env.NODE_ENV === 'production' ? '/data/private' : resolve('storage/private/identity'));
  const storage = createDocumentStorage(root);
  const scan = createDocumentScanner(env.IDENTITY_CLAMAV_SOCKET);
  let encryption: IdentityEncryption | undefined;
  return {
    termsVersion,
    storage,
    scan,
    scanConfigured: Boolean(env.IDENTITY_CLAMAV_SOCKET),
    documents: createIdentityDocuments(storage, scan),
    encryption(): IdentityEncryption {
      try {
        return encryption ??= createIdentityEncryption(loadIdentityKeys(env));
      } catch {
        throw new HttpError(503, 'IDENTITY_KEYS_UNAVAILABLE', 'El servicio de identidad no está disponible temporalmente.');
      }
    },
  };
}

export type IdentityAccountsConfig = ReturnType<typeof identityAccountsConfig>;
