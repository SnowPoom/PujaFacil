import { createDatabase } from '../src/infrastructure/prisma.js';
import { identityAccountsConfig } from '../src/modules/accounts/config.js';
import { reconcileIdentityDocuments } from '../src/modules/documents/reconcile.js';

const database = createDatabase(process.env['IDENTITY_DATABASE_URL'] ?? '');
try {
  console.log(await reconcileIdentityDocuments(database, identityAccountsConfig()));
} catch {
  console.error('Identity no pudo reconciliar los documentos. Revisa PostgreSQL, las claves y el volumen privado.');
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}
