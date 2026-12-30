import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/infrastructure/prisma.js';
import { recordCommercialAudit } from '../../src/modules/security/policy.js';

const database = createDatabase(process.env['TEST_DATABASE_URL'] ?? '');
afterAll(() => database.$disconnect());

describe('auditoría comercial sobre PostgreSQL', () => {
  it('persiste el evento en la transacción y lo descarta al revertirla', async () => {
    const resource = { type: 'ARTICLE' as const, id: 'article-1', correlationId: randomUUID() };
    const rollback = new Error('Cancelar la transacción de prueba');
    const operation = database.$transaction(async (tx) => {
      const eventId = await recordCommercialAudit(tx, {
        userId: 'seller-1', status: 'ACTIVA', roles: ['VENDEDOR'], authVersion: 1, sid: 'session-1', amr: ['pwd'],
      }, 'ARTICLE_SUBMITTED', resource, 'EXITO');
      const row = await tx.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
      expect(row).toMatchObject({
        type: 'security.audit.recorded',
        payload: {
          eventId, source: 'commercial', actorId: 'seller-1', action: 'ARTICLE_SUBMITTED',
          resourceId: resource.id, correlationId: resource.correlationId, result: 'EXITO',
        },
      });
      throw rollback;
    });
    await expect(operation).rejects.toBe(rollback);
    expect(await database.outboxEvent.count({ where: { correlationId: resource.correlationId } })).toBe(0);
  });

  it('propaga el fallo de persistencia de una transacción ya cerrada', async () => {
    const closed = await database.$transaction(async (tx) => tx);
    const resource = { type: 'ARTICLE' as const, id: 'article-1', correlationId: randomUUID() };
    await expect(recordCommercialAudit(closed, null, 'ARTICLE_SUBMITTED', resource, 'DENEGADO', 'ROLE_REQUIRED'))
      .rejects.toMatchObject({ code: 'P2028' });
    expect(await database.outboxEvent.count({ where: { correlationId: resource.correlationId } })).toBe(0);
  });
});
