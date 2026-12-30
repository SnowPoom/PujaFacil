import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { DEMO_USERS } from '@pf/contracts/demo-fixtures';
import { z } from 'zod';
import { createDatabase, type Database } from '../src/infrastructure/prisma.js';
import { identityAccountsConfig } from '../src/modules/accounts/config.js';
import { createAccount } from '../src/modules/accounts/repository.js';
import { hashPassword, strongPasswordSchema } from '../src/modules/crypto/password.js';
import { demoIdentityDocument } from './demo-document.js';

const totpSecret = z.string().regex(/^[A-Z2-7]{32}$/);
const demoMfaSchema = z.strictObject({ admin: totpSecret, auditor: totpSecret, verificador: totpSecret, verificador2: totpSecret });

async function demoSecrets(env: NodeJS.ProcessEnv) {
  try {
    if (!env.IDENTITY_DEMO_PASSWORD_FILE || !env.IDENTITY_DEMO_MFA_FILE) throw new Error('Faltan secretos de demostración.');
    const [password, mfa] = await Promise.all([
      readFile(env.IDENTITY_DEMO_PASSWORD_FILE, 'utf8'), readFile(env.IDENTITY_DEMO_MFA_FILE, 'utf8'),
    ]);
    const secrets = demoMfaSchema.parse(JSON.parse(mfa) as unknown);
    if (new Set(Object.values(secrets)).size !== 4) throw new Error('Cada cuenta privilegiada requiere un secreto propio.');
    return { password: strongPasswordSchema.parse(password.replace(/\r?\n$/, '')), mfa: secrets };
  } catch {
    throw new Error('Revisa los archivos de credenciales ficticias del seed de Identity.');
  }
}

/** A repeated seed leaves existing accounts, roles, documents and credentials intact. */
export async function seed(database: Database, env = process.env): Promise<number> {
  const existing = await database.user.findMany({
    where: { id: { in: DEMO_USERS.map(({ id }) => id) } }, select: { id: true },
  });
  const existingIds = new Set(existing.map(({ id }) => id));
  const newFixtures = DEMO_USERS.filter(({ id }) => !existingIds.has(id));
  if (newFixtures.length === 0) return 0;

  const config = identityAccountsConfig(env);
  const encryption = config.encryption();
  const demo = await demoSecrets(env);
  const upload = demoIdentityDocument();
  let created = 0;
  for (const fixture of newFixtures) {
    const { id, key, status } = fixture;
    const email = `${key}@pujafacil.test`;
    const passwordHash = await hashPassword(demo.password);
    const document = await config.documents.stageFixture(id, upload, status === 'ACTIVA', encryption);
    const secret = demo.mfa[key as keyof typeof demo.mfa];
    try {
      await createAccount(database, {
        id, status, emailLookup: encryption.emailLookup(email), emailEncrypted: encryption.encrypt(email, [id, 'email']),
        nameEncrypted: encryption.encrypt(`Cuenta ficticia ${key}`, [id, 'name']),
        cedulaEncrypted: encryption.encrypt(`90${id.slice(-8)}`, [id, 'cedula']),
        passwordHash, termsVersion: config.termsVersion, termsAcceptedAt: new Date(),
        roles: { create: fixture.roles.map((role) => ({ role })) },
        ...(secret ? { mfa: { create: { encryptedSecret: encryption.encrypt(secret, [id, 'mfa']), enabledAt: new Date() } } } : {}),
      }, document, `identity-demo-${key}`);
      created++;
    } catch (error) {
      await config.documents.compensate(database, document);
      if (!await database.user.findUnique({ where: { id }, select: { id: true } })) throw error;
    }
  }
  return created;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const database = createDatabase(process.env['IDENTITY_DATABASE_URL'] ?? '');
  try {
    console.log(`Seed de Identity: ${await seed(database)} cuentas ficticias creadas.`);
  } finally {
    await database.$disconnect();
  }
}
