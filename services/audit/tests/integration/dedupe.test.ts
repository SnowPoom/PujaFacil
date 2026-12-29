import { claimEvent } from '@pf/server';
import { afterAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/infrastructure/prisma.js';

const database = createDatabase(process.env['TEST_DATABASE_URL'] ?? '');
afterAll(() => database.$disconnect());

describe('deduplicación de eventos sobre PostgreSQL', () => {
  it('acepta un evento una sola vez, también con entregas simultáneas', async () => {
    const eventId = crypto.randomUUID();
    const claims = await Promise.all(
      [1, 2, 3].map(() => database.$transaction((tx) => claimEvent(tx, eventId))),
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  it('permite reprocesar si la transacción que lo reclamó se revirtió', async () => {
    const eventId = crypto.randomUUID();
    const failed = database.$transaction(async (tx) => {
      await claimEvent(tx, eventId);
      throw new Error('falla al persistir');
    });
    await expect(failed).rejects.toThrow();
    expect(await database.$transaction((tx) => claimEvent(tx, eventId))).toBe(true);
  });
});
