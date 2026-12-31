import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { identityEmailSchema } from '@pf/contracts';
import type { IdentityKeys } from './keys.js';

const IV_BYTES = 12;
const TAG_BYTES = 16;
type Context = readonly [userId: string, field: string, ...scope: (string | number)[]];
const aad = (context: Context, keyId: string) => Buffer.from(JSON.stringify(['pf.identity.aes-gcm.v1', keyId, ...context]));

function decode(value: string, bytes?: number): Buffer {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) throw new Error('Envelope inválido.');
  const result = Buffer.from(value, 'base64url');
  if (result.toString('base64url') !== value || (bytes !== undefined && result.length !== bytes)) {
    throw new Error('Envelope inválido.');
  }
  return result;
}

export function createIdentityEncryption(keys: IdentityKeys) {
  const activeKey = keys.encryptionKeys.get(keys.activeKeyId);
  if (!activeKey) throw new Error('No hay clave activa de Identity.');
  return {
    encrypt(value: string | Buffer, context: Context): string {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv('aes-256-gcm', activeKey, iv, { authTagLength: TAG_BYTES });
      cipher.setAAD(aad(context, keys.activeKeyId));
      const ciphertext = Buffer.concat([cipher.update(typeof value === 'string' ? Buffer.from(value) : value), cipher.final()]);
      return ['v1', keys.activeKeyId, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'),
        ciphertext.toString('base64url')].join('.');
    },
    decrypt(envelope: string, context: Context): Buffer {
      const [version, keyId, iv, tag, bytes, ...extra] = envelope.split('.');
      const key = keyId && keys.encryptionKeys.get(keyId);
      if (version !== 'v1' || !keyId || !key || !iv || !tag || bytes === undefined || extra.length !== 0) {
        throw new Error('Envelope de Identity inválido.');
      }
      const decipher = createDecipheriv('aes-256-gcm', key, decode(iv, IV_BYTES), { authTagLength: TAG_BYTES });
      decipher.setAAD(aad(context, keyId));
      decipher.setAuthTag(decode(tag, TAG_BYTES));
      return Buffer.concat([decipher.update(decode(bytes)), decipher.final()]);
    },
    emailLookup(email: string): string {
      return createHmac('sha256', keys.lookupKey).update(identityEmailSchema.parse(email)).digest('hex');
    },
  };
}

export type IdentityEncryption = ReturnType<typeof createIdentityEncryption>;
