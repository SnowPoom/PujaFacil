import { readFileSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const keyId = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/);
const hexKey = z.string().regex(/^[a-f0-9]{64}$/i);
const keyringSchema = z.strictObject({ activeKeyId: keyId, keys: z.record(keyId, hexKey) });

export interface IdentityKeys {
  activeKeyId: string;
  encryptionKeys: ReadonlyMap<string, Buffer>;
  lookupKey: Buffer;
}

export function parseIdentityKeys(json: unknown, lookupHex: string): IdentityKeys {
  const { keys, activeKeyId } = keyringSchema.parse(json);
  const lookupKey = Buffer.from(hexKey.parse(lookupHex.trim()), 'hex');
  const encryptionKeys = new Map(Object.entries(keys).map(([id, hex]) => [id, Buffer.from(hex, 'hex')]));
  if (!encryptionKeys.has(activeKeyId) || [...encryptionKeys.values()].some((key) => timingSafeEqual(key, lookupKey))) {
    throw new Error('El llavero de Identity no tiene una clave activa independiente.');
  }
  return { activeKeyId, encryptionKeys, lookupKey };
}

export function loadIdentityKeys(env = process.env): IdentityKeys {
  try {
    const { IDENTITY_KEYRING_FILE: keyring, IDENTITY_EMAIL_LOOKUP_KEY_FILE: lookup } = env;
    if (!keyring || !lookup) throw new Error('Faltan las rutas de secretos.');
    return parseIdentityKeys(JSON.parse(readFileSync(keyring, 'utf8')) as unknown, readFileSync(lookup, 'utf8'));
  } catch {
    // The validation errors can describe the contents of a key file.
    throw new Error('Revisa los archivos de claves de cifrado y búsqueda de Identity.');
  }
}
