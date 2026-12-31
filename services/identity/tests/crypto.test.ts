import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createIdentityEncryption } from '../src/modules/crypto/encryption.js';
import { parseIdentityKeys } from '../src/modules/crypto/keys.js';
import { hashPassword, strongPasswordSchema, verifyPassword } from '../src/modules/crypto/password.js';

const first = randomBytes(32).toString('hex');
const second = randomBytes(32).toString('hex');
const lookup = randomBytes(32).toString('hex');
const fixturePassword = 'Flores del viento 🐋 en abril';

describe('protección de datos de Identity', () => {
  it('vincula el ciphertext al titular y al campo, y rechaza una etiqueta alterada', () => {
    const encryption = createIdentityEncryption(parseIdentityKeys({ activeKeyId: 'a', keys: { a: first } }, lookup));
    const context = ['fixture-1', 'email'] as const;
    const envelope = encryption.encrypt('sintetico@pujafacil.test', context);
    expect(encryption.encrypt('sintetico@pujafacil.test', context)).not.toBe(envelope);
    expect(encryption.decrypt(envelope, context).toString()).toBe('sintetico@pujafacil.test');
    expect(() => encryption.decrypt(envelope, ['fixture-2', 'email'])).toThrow();
    expect(() => encryption.decrypt(envelope, ['fixture-1', 'name'])).toThrow();
    const parts = envelope.split('.');
    const tag = Buffer.from(parts[3] ?? '', 'base64url');
    const leading = tag[0];
    if (leading === undefined) throw new Error('Falta la etiqueta de la prueba.');
    tag[0] = leading ^ 1;
    parts[3] = tag.toString('base64url');
    expect(() => encryption.decrypt(parts.join('.'), context)).toThrow();
  });

  it('rota la clave activa, conserva lectura histórica y usa un HMAC independiente', () => {
    const original = createIdentityEncryption(parseIdentityKeys({ activeKeyId: 'a', keys: { a: first } }, lookup));
    const rotated = createIdentityEncryption(parseIdentityKeys({ activeKeyId: 'b', keys: { a: first, b: second } }, lookup));
    const context = ['fixture-1', 'document', 'v1'] as const;
    const before = original.encrypt(Buffer.from([0, 255]), context);
    expect(rotated.decrypt(before, context)).toEqual(Buffer.from([0, 255]));
    expect(rotated.encrypt('new', context)).toMatch(/^v1\.b\./);
    expect(rotated.emailLookup(' Cuenta@PujaFacil.test ')).toBe(original.emailLookup('cuenta@pujafacil.test'));
    expect(() => parseIdentityKeys({ activeKeyId: 'a', keys: { a: first } }, first)).toThrow();
  });

  it('usa scrypt con sal distinta y respeta la contraseña Unicode exacta', async () => {
    const [firstHash, secondHash] = await Promise.all([hashPassword(fixturePassword), hashPassword(fixturePassword)]);
    expect(firstHash).toMatch(/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/);
    expect(firstHash.split(':')[1]).not.toBe(secondHash.split(':')[1]);
    await expect(verifyPassword(fixturePassword, firstHash)).resolves.toBe(true);
    await expect(verifyPassword(`${fixturePassword}!`, firstHash)).resolves.toBe(false);
    expect(strongPasswordSchema.safeParse('password123456789').success).toBe(false);
    expect(strongPasswordSchema.safeParse('A'.repeat(14)).success).toBe(false);
    expect(strongPasswordSchema.safeParse(`${fixturePassword}${'🐋'.repeat(64)}`).success).toBe(false);
  });

  it('rechaza contraseñas comunes con variantes, pero acepta frases Unicode hasta 64 caracteres', () => {
    for (const password of ['Barcelona20272028!', 'Súper-Man_20272028!', 'Te amo mucho 3105', 'Hola mundo 20261230']) {
      expect(strongPasswordSchema.safeParse(password).success).toBe(false);
    }
    expect(strongPasswordSchema.safeParse('Árboles bajo el hielo 🐋').success).toBe(true);
    const boundary = 'Nubes de plata 🐋'.padEnd(65, 'x');
    expect([...boundary]).toHaveLength(64);
    expect(strongPasswordSchema.safeParse(boundary).success).toBe(true);
    expect(strongPasswordSchema.safeParse(boundary + 'x').success).toBe(false);
  });
});
