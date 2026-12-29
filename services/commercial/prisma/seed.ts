import { createDatabase, type Database } from '../src/infrastructure/prisma.js';

/**
 * Datos ficticios de commercial. Propietario: Antony (A1).
 * Debe poder repetirse sin duplicar ni borrar, usar los IDs de `@pf/contracts/demo-fixtures`
 * y no incluir contraseñas por defecto ni datos personales reales.
 */
export async function seed(_database: Database): Promise<void> {
  console.log('Seed de commercial: sin datos todavía (pendiente de Antony, A1)');
}

const database = createDatabase(process.env['COMMERCIAL_DATABASE_URL'] ?? '');
try {
  await seed(database);
} finally {
  await database.$disconnect();
}
