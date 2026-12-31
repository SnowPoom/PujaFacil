import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/infrastructure/prisma.js';
import type { AuctionStatus, ReviewStatus } from '../../generated/prisma/index.js';

/** Reglas que la base de Commercial garantiza aunque falle la validación del servicio. */
const database = createDatabase(process.env['TEST_DATABASE_URL'] ?? '');
afterAll(() => database.$disconnect());

const DAY = 24 * 60 * 60 * 1000;

/** Los CHECK no tienen código propio en Prisma: se reconocen por el nombre de la restricción. */
const violatesCheck = (constraint: string) => ({ message: expect.stringContaining(constraint) });
const DUPLICATE = { code: 'P2002' };
const MISSING_REFERENCE = { code: 'P2003' };

function createArticle() {
  return database.article.create({
    data: {
      ownerId: randomUUID(),
      title: 'Reloj de bolsillo',
      description: 'Pieza ficticia para las pruebas de integración.',
      category: 'Relojes',
      condition: 'Buen estado',
      provenance: 'Colección ficticia de pruebas',
      initialPrice: '100.00',
    },
  });
}

function auctionData(articleId: string, status: AuctionStatus = 'ACTIVA') {
  return {
    articleId,
    articleVersion: 1,
    status,
    startingPrice: '100.00',
    minIncrement: '5.00',
    opensAt: new Date(Date.now() - DAY),
    closesAt: new Date(Date.now() + DAY),
    createdById: randomUUID(),
    buyerFee: '0.00',
    sellerCommission: '0.00',
    deliveryTerms: 'Retiro coordinado por la casa de subastas.',
  };
}

async function createAuction(status?: AuctionStatus) {
  const article = await createArticle();
  return database.auction.create({ data: auctionData(article.id, status) });
}

function bidData(auctionId: string, sequence = 1) {
  return {
    auctionId,
    buyerId: randomUUID(),
    alias: 'Postor 1',
    amount: '100.00',
    requestId: randomUUID(),
    receivedAt: new Date(),
    sequence,
  };
}

async function createAward() {
  const auction = await createAuction('ADJUDICADA');
  const bid = await database.bid.create({ data: bidData(auction.id) });
  return database.award.create({ data: { auctionId: auction.id, bidId: bid.id, buyerId: bid.buyerId } });
}

async function createOrder() {
  const award = await createAward();
  return database.paymentOrder.create({
    data: { awardId: award.id, buyerId: award.buyerId, amount: '100.00', dueAt: new Date(Date.now() + DAY) },
  });
}

describe('artículos, archivos y revisiones', () => {
  it('rechaza un precio inicial que no sea positivo', async () => {
    const article = await createArticle();
    await expect(database.article.update({ where: { id: article.id }, data: { initialPrice: '0.00' } }))
      .rejects.toMatchObject(violatesCheck('Article_initialPrice_check'));
  });

  it('no admite documentos de identidad entre los archivos comerciales', async () => {
    const article = await createArticle();
    const file = { articleId: article.id, version: 1, hash: 'a'.repeat(64), mimeType: 'image/jpeg' };
    await expect(database.commercialFile.create({ data: { ...file, kind: 'IDENTIDAD', storageKey: randomUUID() } }))
      .rejects.toMatchObject(violatesCheck('CommercialFile_kind_check'));
  });

  it('mantiene una sola revisión abierta por artículo', async () => {
    const article = await createArticle();
    const review = (articleVersion: number) => ({ articleId: article.id, articleVersion, verifierId: randomUUID() });
    const first = await database.review.create({ data: review(1) });
    await expect(database.review.create({ data: review(2) })).rejects.toMatchObject(DUPLICATE);

    await database.review.update({
      where: { id: first.id },
      data: { status: 'REQUIERE_CORRECCIONES', comments: 'Falta procedencia', decidedAt: new Date() },
    });
    await expect(database.review.create({ data: review(2) })).resolves.toMatchObject({ status: 'PENDIENTE' });
  });

  it('exige fecha y comentario en un dictamen', async () => {
    const article = await createArticle();
    const review = await database.review.create({
      data: { articleId: article.id, articleVersion: 1, verifierId: randomUUID() },
    });
    const decide = (data: { status: ReviewStatus; comments?: string; decidedAt?: Date }) =>
      database.review.update({ where: { id: review.id }, data });
    await expect(decide({ status: 'APROBADO', decidedAt: new Date() }))
      .rejects.toMatchObject(violatesCheck('Review_decision_check'));
    await expect(decide({ status: 'APROBADO', comments: 'Conforme' }))
      .rejects.toMatchObject(violatesCheck('Review_decision_check'));
  });
});

describe('subastas y pujas', () => {
  it('permite un solo proceso vigente por artículo y otro después de cancelar', async () => {
    const first = await createAuction('BORRADOR');
    const again = () => database.auction.create({ data: auctionData(first.articleId, 'PROGRAMADA') });
    await expect(again()).rejects.toMatchObject(DUPLICATE);

    await database.auction.update({ where: { id: first.id }, data: { status: 'CANCELADA' } });
    await expect(again()).resolves.toMatchObject({ status: 'PROGRAMADA' });
  });

  it('crea una sola subasta cuando dos peticiones compiten por el mismo artículo', async () => {
    const article = await createArticle();
    const results = await Promise.allSettled([1, 2].map(() => database.auction.create({ data: auctionData(article.id) })));
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('rechaza importes y fechas incoherentes', async () => {
    const article = await createArticle();
    const create = (data: object) => database.auction.create({ data: { ...auctionData(article.id), ...data } });
    await expect(create({ minIncrement: '0.00' })).rejects.toMatchObject(violatesCheck('Auction_amounts_check'));
    await expect(create({ buyerFee: '-1.00' })).rejects.toMatchObject(violatesCheck('Auction_amounts_check'));
    await expect(create({ closesAt: new Date(Date.now() - 2 * DAY) }))
      .rejects.toMatchObject(violatesCheck('Auction_dates_check'));
  });

  it('solo acepta como ganadora una puja de la misma subasta', async () => {
    const auction = await createAuction();
    const other = await createAuction();
    const own = await database.bid.create({ data: bidData(auction.id) });
    const foreign = await database.bid.create({ data: bidData(other.id) });
    const win = (winnerBidId: string) => database.auction.update({ where: { id: auction.id }, data: { winnerBidId } });

    await expect(win(foreign.id)).rejects.toMatchObject(MISSING_REFERENCE);
    await expect(database.award.create({ data: { auctionId: auction.id, bidId: foreign.id, buyerId: foreign.buyerId } }))
      .rejects.toMatchObject(MISSING_REFERENCE);
    await expect(win(own.id)).resolves.toMatchObject({ winnerBidId: own.id });
  });

  it('no repite el orden ni la solicitud de una puja', async () => {
    const auction = await createAuction();
    const data = bidData(auction.id);
    await database.bid.create({ data });
    await expect(database.bid.create({ data: { ...data, requestId: randomUUID() } })).rejects.toMatchObject(DUPLICATE);
    await expect(database.bid.create({ data: { ...data, sequence: 2 } })).rejects.toMatchObject(DUPLICATE);
  });

  it('guarda una sola decisión por solicitud y exige el motivo del rechazo', async () => {
    const auction = await createAuction();
    const data = {
      auctionId: auction.id,
      buyerId: randomUUID(),
      requestId: randomUUID(),
      amount: '1.00',
      result: 'RECHAZADA' as const,
      originEvidence: {},
      receiptEvidence: {},
      receivedAt: new Date(),
    };
    await expect(database.bidOperation.create({ data }))
      .rejects.toMatchObject(violatesCheck('BidOperation_reasonCode_check'));
    await database.bidOperation.create({ data: { ...data, reasonCode: 'AMOUNT_TOO_LOW' } });
    await expect(database.bidOperation.create({ data: { ...data, reasonCode: 'AMOUNT_TOO_LOW' } }))
      .rejects.toMatchObject(DUPLICATE);
  });
});

describe('adjudicación, pago y entrega', () => {
  it('admite una adjudicación por subasta y una orden y una entrega por adjudicación', async () => {
    const order = await createOrder();
    const award = await database.award.findUniqueOrThrow({ where: { id: order.awardId } });
    const later = await database.bid.create({ data: bidData(award.auctionId, 2) });
    await expect(database.award.create({ data: { auctionId: award.auctionId, bidId: later.id, buyerId: later.buyerId } }))
      .rejects.toMatchObject(DUPLICATE);
    await expect(database.paymentOrder.create({
      data: { awardId: award.id, buyerId: award.buyerId, amount: '100.00', dueAt: new Date() },
    })).rejects.toMatchObject(DUPLICATE);

    await database.delivery.create({ data: { awardId: award.id, reference: randomUUID() } });
    await expect(database.delivery.create({ data: { awardId: award.id, reference: randomUUID() } }))
      .rejects.toMatchObject(DUPLICATE);
  });

  it('no duplica operaciones de pago y solo admite USD', async () => {
    const order = await createOrder();
    const data = {
      orderId: order.id,
      requestId: randomUUID(),
      kind: 'PAGO' as const,
      provider: 'KUSHKI',
      providerTransactionId: randomUUID(),
      amount: '100.00',
    };
    await database.paymentOperation.create({ data });
    await expect(database.paymentOperation.create({ data: { ...data, providerTransactionId: randomUUID() } }))
      .rejects.toMatchObject(DUPLICATE);
    await expect(database.paymentOperation.create({ data: { ...data, requestId: randomUUID() } }))
      .rejects.toMatchObject(DUPLICATE);
    await expect(database.paymentOrder.update({ where: { id: order.id }, data: { currency: 'EUR' } }))
      .rejects.toMatchObject(violatesCheck('PaymentOrder_currency_check'));
  });

  it('impide borrar registros que tienen historial', async () => {
    const order = await createOrder();
    const award = await database.award.findUniqueOrThrow({ where: { id: order.awardId } });
    await expect(database.award.delete({ where: { id: award.id } })).rejects.toMatchObject(MISSING_REFERENCE);
    await expect(database.auction.delete({ where: { id: award.auctionId } })).rejects.toMatchObject(MISSING_REFERENCE);
    await expect(database.bid.delete({ where: { id: award.bidId } })).rejects.toMatchObject(MISSING_REFERENCE);
  });
});
