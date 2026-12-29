import { PrismaClient } from '../../generated/prisma/index.js';

export type Database = PrismaClient;

/** Único cliente de la BD de Commercial. La conexión se abre con la primera consulta. */
export function createDatabase(url: string): Database {
  return new PrismaClient({ datasourceUrl: url, log: [] });
}
