/**
 * Contrato de entregas y disputas. Propietario: Antony (A5).
 * Esquemas Zod y DTO del dominio; los estados y tipos comunes están en ../common.
 */
import { z } from 'zod';
import { deliveryStatusSchema, disputeStatusSchema, idSchema, isoDateSchema, pageQuerySchema } from '../common.js';

const reasonSchema = z.string().trim().min(3).max(1000);
const receiptRefSchema = z.string().trim().min(1).max(120);

export const deliveryViewSchema = z.strictObject({
  id: idSchema,
  reference: z.string().min(1).max(40),
  auctionId: idSchema,
  status: deliveryStatusSchema,
  scheduledAt: isoDateSchema.nullable(),
  receiptRef: receiptRefSchema.optional(),
});
export type DeliveryView = z.infer<typeof deliveryViewSchema>;

export const deliveriesQuerySchema = pageQuerySchema.extend({ status: deliveryStatusSchema.optional() });
export type DeliveriesQuery = z.infer<typeof deliveriesQuerySchema>;

export const deliveryActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('PROGRAMAR'), scheduledAt: isoDateSchema }),
  z.strictObject({ action: z.literal('RECIBIR_CASA'), receiptRef: receiptRefSchema }),
  z.strictObject({ action: z.literal('ENTREGAR_COMPRADOR'), receiptRef: receiptRefSchema }),
  z.strictObject({ action: z.literal('COMPLETE') }),
  z.strictObject({ action: z.literal('INCIDENCIA'), reason: reasonSchema }),
  z.strictObject({ action: z.literal('EXCEPCION_COORDINAR'), reason: reasonSchema }),
]);
export type DeliveryAction = z.infer<typeof deliveryActionSchema>;

export const disputeReasonSchema = z.strictObject({ reason: reasonSchema });
export type DisputeReason = z.infer<typeof disputeReasonSchema>;

export const disputeViewSchema = z.strictObject({
  id: idSchema,
  deliveryId: idSchema,
  reason: z.string(),
  status: disputeStatusSchema,
  createdAt: isoDateSchema,
  resolvedAt: isoDateSchema.optional(),
});
export type DisputeView = z.infer<typeof disputeViewSchema>;
