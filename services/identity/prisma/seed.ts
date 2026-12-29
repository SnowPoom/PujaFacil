import { createDatabase, type Database } from '../src/infrastructure/prisma.js';

/**
 * Datos ficticios de identity. Propietario: Christian (C1).
 * Debe poder repetirse sin duplicar ni borrar, usar los IDs de `@pf/contracts/demo-fixtures`
 * y no incluir contraseñas por defecto ni datos personales reales.
 */
export async function seed(_database: Database): Promise<void> {
  console.log('Seed de identity: sin datos todavía (pendiente de Christian, C1)');
}

const database = createDatabase(process.env['IDENTITY_DATABASE_URL'] ?? '');
try {
  await seed(database);
} finally {
  await database.$disconnect();
}
