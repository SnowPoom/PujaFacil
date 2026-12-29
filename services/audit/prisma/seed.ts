import { createDatabase, type Database } from '../src/infrastructure/prisma.js';

/**
 * Datos ficticios de audit. Propietario: Jonathan (J3).
 * Debe poder repetirse sin duplicar ni borrar, usar los IDs de `@pf/contracts/demo-fixtures`
 * y no incluir contraseñas por defecto ni datos personales reales.
 */
export async function seed(_database: Database): Promise<void> {
  console.log('Seed de audit: sin datos todavía (pendiente de Jonathan, J3)');
}

const database = createDatabase(process.env['AUDIT_DATABASE_URL'] ?? '');
try {
  await seed(database);
} finally {
  await database.$disconnect();
}
