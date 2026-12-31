import { describe, expect, it } from 'vitest';
import {
  auctionActionSchema, auctionCreateSchema, deliveryActionSchema, orderActionSchema, reviewDecisionSchema,
  reviewHistoryItemSchema, reviewsQuerySchema,
} from '../src/index.js';

const auction = {
  articleId: 'article-1',
  startingPrice: '100.00',
  minIncrement: '5.00',
  opensAt: '2027-01-02T10:00:00Z',
  closesAt: '2027-01-03T10:00:00Z',
  buyerFee: '0.00',
  sellerCommission: '0.00',
  deliveryTerms: 'Retiro coordinado',
};

describe('contratos de Commercial', () => {
  it('completa los valores por defecto de una subasta', () => {
    expect(auctionCreateSchema.parse(auction)).toMatchObject({ paymentHours: 48, publish: false });
  });

  it.each([
    ['precio cero', { startingPrice: '0.00' }],
    ['importe numérico', { minIncrement: 5 }],
    ['un solo decimal', { minIncrement: '5.0' }],
    ['cargo negativo', { buyerFee: '-1.00' }],
    ['cierre anterior a la apertura', { closesAt: '2027-01-01T10:00:00Z' }],
    ['cierre igual a la apertura', { closesAt: '2027-01-02T10:00:00.000Z' }],
    ['campo desconocido', { createdById: 'admin' }],
  ])('rechaza una subasta con %s', (_case, change) => {
    expect(auctionCreateSchema.safeParse({ ...auction, ...change }).success).toBe(false);
  });

  it('exige a cada acción de subasta los datos que utiliza', () => {
    const valid = (input: object) => auctionActionSchema.safeParse(input).success;
    expect(valid({ action: 'PUBLISH' })).toBe(true);
    expect(valid({ action: 'SUSPEND' })).toBe(false);
    expect(valid({ action: 'RESUME', reason: 'Revisado' })).toBe(false);
    expect(valid({ action: 'RESUME', reason: 'Revisado', closesAt: auction.closesAt })).toBe(true);
    expect(valid({ action: 'REAPPROVE', reason: 'Rectificado', articleVersion: 2 })).toBe(true);
    expect(valid({ action: 'CLOSE', reason: 'Otro' })).toBe(false);
  });

  it('no admite un dictamen pendiente ni sin motivo', () => {
    const decision = { status: 'APROBADO', comments: 'Conforme', articleVersion: 1 };
    expect(reviewDecisionSchema.safeParse(decision).success).toBe(true);
    expect(reviewDecisionSchema.safeParse({ ...decision, status: 'PENDIENTE' }).success).toBe(false);
    expect(reviewDecisionSchema.safeParse({ ...decision, comments: '   ' }).success).toBe(false);
  });

  it('no muestra el verificador al vendedor', () => {
    expect(Object.keys(reviewHistoryItemSchema.shape)).not.toContain('verifierId');
    expect(reviewsQuerySchema.parse({})).toMatchObject({ scope: 'assigned', page: 1, pageSize: 20 });
  });

  it('exige constancia o motivo en órdenes y entregas', () => {
    expect(orderActionSchema.safeParse({ action: 'CANCEL_AWARD' }).success).toBe(false);
    expect(deliveryActionSchema.safeParse({ action: 'ENTREGAR_COMPRADOR' }).success).toBe(false);
    expect(deliveryActionSchema.safeParse({ action: 'ENTREGAR_COMPRADOR', receiptRef: 'ACTA-1' }).success).toBe(true);
    expect(deliveryActionSchema.safeParse({ action: 'INCIDENCIA' }).success).toBe(false);
  });
});
