import { createTestDatabase } from '@pf/server/testing';

/** Crea una base vacía, aplica las migraciones reales del servicio y la elimina al terminar. */
export default async function setup(): Promise<() => Promise<void>> {
  const { url, drop } = await createTestDatabase('commercial', new URL('../..', import.meta.url));
  process.env['TEST_DATABASE_URL'] = url;
  return drop;
}
