/**
 * Contrato de órdenes. Propietario: Antony (A4).
 * Esquemas Zod y DTO del dominio; los estados y tipos comunes están en ../common.
 */
import { z } from 'zod';
import {
  awardStatusSchema, idSchema, isoDateSchema, moneySchema, pageQuerySchema, paymentOrderStatusSchema,
} from '../common.js';

export const orderViewSchema = z.strictObject({
  id: idSchema,
  auctionId: idSchema,
  amount: moneySchema,
  currency: z.literal('USD'),
  dueAt: isoDateSchema,
  status: paymentOrderStatusSchema,
  buyerFee: moneySchema,
});
export type OrderView = z.infer<typeof orderViewSchema>;

export const ordersQuerySchema = pageQuerySchema.extend({ status: paymentOrderStatusSchema.optional() });
export type OrdersQuery = z.infer<typeof ordersQuerySchema>;

export const orderActionSchema = z.strictObject({
  action: z.enum(['CANCEL_AWARD', 'REAUCTION']),
  reason: z.string().trim().min(3).max(500),
});
export type OrderAction = z.infer<typeof orderActionSchema>;

export const awardViewSchema = z.strictObject({
  id: idSchema,
  auctionId: idSchema,
  status: awardStatusSchema,
  createdAt: isoDateSchema,
});
export type AwardView = z.infer<typeof awardViewSchema>;

export const orderActionResultSchema = z.strictObject({ order: orderViewSchema, award: awardViewSchema });
export type OrderActionResult = z.infer<typeof orderActionResultSchema>;
