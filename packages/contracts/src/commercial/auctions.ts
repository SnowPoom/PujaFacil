/**
 * Contrato de subastas. Propietario: Antony (A3/A4).
 * Esquemas Zod y DTO del dominio; los estados y tipos comunes están en ../common.
 */
import { z } from 'zod';
import { auctionStatusSchema, idSchema, isoDateSchema, moneySchema, pageQuerySchema } from '../common.js';

const positiveMoneySchema = moneySchema.refine((amount) => /[1-9]/.test(amount), 'El importe debe ser mayor que cero.');
const versionSchema = z.number().int().min(1);
const aliasSchema = z.string().min(1).max(60);
const reasonSchema = z.string().trim().min(3).max(500);

export const auctionCreateSchema = z.strictObject({
  articleId: idSchema,
  startingPrice: positiveMoneySchema,
  minIncrement: positiveMoneySchema,
  opensAt: isoDateSchema,
  closesAt: isoDateSchema,
  paymentHours: z.number().int().min(1).max(720).default(48),
  /** Importes en USD, no porcentajes. */
  buyerFee: moneySchema,
  sellerCommission: moneySchema,
  deliveryTerms: z.string().trim().min(3).max(2000),
  publish: z.boolean().default(false),
}).refine((auction) => Date.parse(auction.opensAt) < Date.parse(auction.closesAt), {
  path: ['closesAt'],
  message: 'El cierre debe ser posterior a la apertura.',
});
export type AuctionCreate = z.infer<typeof auctionCreateSchema>;

export const auctionActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('PUBLISH') }),
  z.strictObject({ action: z.literal('SUSPEND'), reason: reasonSchema }),
  z.strictObject({ action: z.literal('RESUME'), reason: reasonSchema, closesAt: isoDateSchema }),
  z.strictObject({ action: z.literal('CANCEL'), reason: reasonSchema }),
  z.strictObject({ action: z.literal('REAPPROVE'), reason: reasonSchema, articleVersion: versionSchema }),
]);
export type AuctionAction = z.infer<typeof auctionActionSchema>;

export const auctionsQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  status: auctionStatusSchema.optional(),
});
export type AuctionsQuery = z.infer<typeof auctionsQuerySchema>;

export const auctionPermissionsSchema = z.strictObject({
  canBid: z.boolean(),
  canChat: z.boolean(),
  canManage: z.boolean(),
});

export const auctionBaseViewSchema = z.strictObject({
  id: idSchema,
  status: auctionStatusSchema,
  opensAt: isoDateSchema,
  closesAt: isoDateSchema,
  serverNow: isoDateSchema,
  startingPrice: moneySchema,
  minIncrement: moneySchema,
  minNextBid: moneySchema,
  bidCount: z.number().int().nonnegative(),
  version: versionSchema,
  sellerAlias: aliasSchema,
  winnerAlias: aliasSchema.optional(),
  buyerFee: moneySchema,
  /** Solo para el vendedor del lote y la administración. */
  sellerCommission: moneySchema.optional(),
  paymentHours: z.number().int().min(1),
  deliveryTerms: z.string(),
  permissions: auctionPermissionsSchema,
});
export type AuctionBaseView = z.infer<typeof auctionBaseViewSchema>;
