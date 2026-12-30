/**
 * Crea una migración del servicio actual: npm run db:migration --workspace=@pf/<servicio> -- <nombre>
 * Usa la base desechable de compose.test.yml como sombra, porque el rol migrador no puede crear bases.
 * Solo genera el SQL para revisarlo; se aplica con docker compose o en las pruebas de integración.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const name = process.argv[2];
if (!name || !/^[a-z0-9_]+$/.test(name)) {
  console.error('Indica un nombre en minúsculas, por ejemplo: articles_and_reviews');
  process.exit(1);
}
const prisma = createRequire(join(process.cwd(), 'package.json')).resolve('prisma/build/index.js');
const sql = execFileSync(
  process.execPath,
  [
    prisma,
    'migrate',
    'diff',
    '--from-migrations=prisma/migrations',
    '--to-schema-datamodel=prisma/schema.prisma',
    '--shadow-database-url=postgresql://postgres:test@127.0.0.1:55432/shadow',
    '--script',
  ],
  { encoding: 'utf8' },
);
if (sql.includes('This is an empty migration')) {
  console.log('El esquema no tiene cambios respecto a las migraciones.');
  process.exit(0);
}
const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const directory = join('prisma/migrations', `${stamp}_${name}`);
mkdirSync(directory, { recursive: true });
writeFileSync(join(directory, 'migration.sql'), sql);
console.log(`Revisa ${directory.replaceAll('\\', '/')}/migration.sql`);
