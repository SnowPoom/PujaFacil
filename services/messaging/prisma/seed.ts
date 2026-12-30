import { createDatabase, type Database } from '../src/infrastructure/prisma.js';

/**
 * Datos ficticios de messaging. Propietario: Kevin (K0).
 * Debe poder repetirse sin duplicar ni borrar, usar los IDs de `@pf/contracts/demo-fixtures`
 * y no incluir contraseñas por defecto ni datos personales reales.
 */
export async function seed(_database: Database): Promise<void> {
  console.log('Seed de messaging: sin datos todavía (pendiente de Kevin, K0)');
}

const database = createDatabase(process.env['MESSAGING_DATABASE_URL'] ?? '');
try {
  await seed(database);
} finally {
  await database.$disconnect();
}
