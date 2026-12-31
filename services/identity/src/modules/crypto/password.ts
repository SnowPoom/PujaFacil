import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { identityPasswordSchema } from '@pf/contracts';
import { z } from 'zod';

// 32 MiB per derivation, three mixing passes. Keep the encoding/version stable until the next rotation.
const parameters = { N: 32_768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const prefix = 'scrypt-v1';
// Common defaults, names, keyboard patterns and phrases in Spanish and English.
// Entries use the same compact spelling as the lookup below.
const commonPasswords = new Set([
  'abc123', 'access', 'administrator', 'administrador', 'amor', 'anonymous', 'argentina',
  'arsenal', 'azerty', 'barcelona', 'baseball', 'batman', 'bienvenido', 'bienvenida',
  'buenasnoches', 'buenosdias', 'cambiame', 'carlos', 'chocolate', 'computer', 'contrasena',
  'corazon', 'diosesamor', 'dragon', 'ecuador', 'elephant', 'estrellita', 'facebook',
  'familia', 'federico', 'fernando', 'football', 'forrestgump', 'fortnite', 'freedom',
  'fuckyou', 'gabriel', 'guayaquil', 'guillermo', 'harley', 'hector', 'helloworld',
  'holahola', 'holamundo', 'holaquetal', 'hunter', 'iloveyou', 'internet', 'jesucristo',
  'jennifer', 'jessica', 'jordan', 'juanpablo', 'leonardo', 'letmein', 'liverpool',
  'loveyou', 'madrid', 'manchester', 'maradona', 'marcelo', 'mariajose', 'mariposa',
  'master', 'matrix', 'mercedes', 'michael', 'michelle', 'miclave', 'micontrasena',
  'minecraft', 'monkey', 'mylife', 'nicole', 'nintendo', 'nothing', 'palomita',
  'passw0rd', 'pepito', 'pokemon', 'princesa', 'princess', 'pujafacil', 'quito',
  'realmadrid', 'roberto', 'rodrigo', 'samantha', 'santiago', 'school', 'secret',
  'seguridad', 'seleccion', 'snoopy', 'soccer', 'sofia', 'spiderman', 'starwars',
  'sunshine', 'superman', 'sweetheart', 'teamo', 'teamomucho', 'testtest', 'thunder',
  'trustno1', 'tupassword', 'valentina', 'victoria', 'welcome', 'whatever', 'windows',
]);
const derive = (password: string, salt: Buffer): Promise<Buffer> => new Promise((resolve, reject) => {
  scrypt(password, salt, 32, parameters, (error, key) => {
    if (error) reject(error);
    else resolve(key);
  });
});

export const strongPasswordSchema = identityPasswordSchema.refine((password) => {
  // Normalize only the blocklist input. Password verification always uses the submitted bytes.
  const compact = password.normalize('NFKD').replace(/[\p{M}\p{P}\p{S}\s]/gu, '').toLowerCase();
  const pattern = compact || password.normalize('NFKC').replace(/\s/gu, '');
  return password.isWellFormed() && pattern.length > 0 &&
    !commonPasswords.has(pattern) && !commonPasswords.has(pattern.replace(/\d+$/, '')) &&
    !/123456|654321|987654|password|qwerty|contrasena|letmein|abcdefgh|asdfgh|zxcvbn/.test(pattern) &&
    !/^(.{1,8})\1+$/u.test(pattern) &&
    !/^(?:admin(?:istrador|istrator)?|welcome|bienvenido|iloveyou|changeme|pujafacil|correcthorsebatterystaple)\d*$/.test(pattern);
}, 'Evita contraseñas comunes, secuencias y patrones repetidos.');

const encodedHash = z.string().regex(/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(strongPasswordSchema.parse(password), salt);
  return `${prefix}:${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!password.isWellFormed() || !identityPasswordSchema.safeParse(password).success || !encodedHash.safeParse(stored).success) {
    return false;
  }
  const [, salt, hash] = stored.split(':') as [string, string, string];
  const candidate = await derive(password, Buffer.from(salt, 'hex'));
  return timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}
