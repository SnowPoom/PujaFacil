import { demoCommercialId, demoUser } from '@pf/contracts/demo-fixtures';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seed } from '../../prisma/seed.js';
import { createDatabase } from '../../src/infrastructure/prisma.js';

const database = createDatabase(process.env['TEST_DATABASE_URL'] ?? '');
const seeded = { id: { startsWith: 'cseed2026' } };

describe('seed de commercial', () => {
  let created = 0;
  beforeAll(async () => {
    created = await seed(database);
  });
  afterAll(() => database.$disconnect());

  it('crea lotes en los estados que necesitan los demás módulos', async () => {
    expect(created).toBe(24);
    const articles = await database.article.groupBy({ by: ['status'], where: seeded, _count: true });
    expect(Object.fromEntries(articles.map(({ status, _count }) => [status, _count]))).toMatchObject({
      BORRADOR: 3, PENDIENTE_REVISION: 3, REQUIERE_CORRECCIONES: 1, RECHAZADO: 1, ASOCIADO_SUBASTA: 6, APROBADO: 10,
    });
    const auctions = await database.auction.findMany({ where: seeded });
    const now = new Date();
    const active = auctions.filter(({ status }) => status === 'ACTIVA');
    const scheduled = auctions.filter(({ status }) => status === 'PROGRAMADA');
    expect([active.length, scheduled.length, auctions.length]).toEqual([4, 2, 6]);
    expect(active.every(({ opensAt, closesAt }) => opensAt < now && closesAt > now)).toBe(true);
    expect(scheduled.every(({ opensAt }) => opensAt > now)).toBe(true);
  });

  it('respeta las reglas de aprobación y de pujas', async () => {
    const auctions = await database.auction.findMany({
      where: seeded, include: { article: { include: { reviews: true } }, bids: { orderBy: { sequence: 'asc' } } },
    });
    for (const auction of auctions) {
      expect(auction.article.reviews).toMatchObject([{ status: 'APROBADO', articleVersion: auction.articleVersion }]);
      expect(auction.version).toBe(1 + auction.bids.length);
      expect(auction.bids.map(({ buyerId }) => buyerId)).not.toContain(auction.article.ownerId);
    }
    const [bids] = auctions.map((auction) => auction.bids).filter((list) => list.length > 0);
    expect(bids?.map(({ buyerId }) => buyerId)).toEqual([demoUser('comprador1').id, demoUser('comprador2').id]);
  });

  it('al repetirse no duplica datos ni reabre una subasta cerrada', async () => {
    const id = demoCommercialId(308);
    await database.auction.update({ where: { id }, data: { status: 'CERRADA_SIN_OFERTAS', closedAt: new Date() } });
    expect(await seed(database)).toBe(0);
    expect(await database.auction.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'CERRADA_SIN_OFERTAS' });
    expect(await database.article.count({ where: seeded })).toBe(24);
    expect(await database.auction.count({ where: seeded })).toBe(6);
  });
});
