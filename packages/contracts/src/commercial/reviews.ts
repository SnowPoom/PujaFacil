/**
 * Contrato de revisiones. Propietario: Antony (A2).
 * Esquemas Zod y DTO del dominio; los estados y tipos comunes están en ../common.
 */
import { z } from 'zod';
import { idSchema, isoDateSchema, pageQuerySchema, reviewStatusSchema } from '../common.js';

const versionSchema = z.number().int().min(1);

export const reviewCreateSchema = z.strictObject({
  articleId: idSchema,
  verifierId: idSchema,
  articleVersion: versionSchema,
});
export type ReviewCreate = z.infer<typeof reviewCreateSchema>;

export const reviewDecisionSchema = z.strictObject({
  status: reviewStatusSchema.exclude(['PENDIENTE']),
  comments: z.string().trim().min(3).max(2000),
  articleVersion: versionSchema,
});
export type ReviewDecision = z.infer<typeof reviewDecisionSchema>;

export const reviewsQuerySchema = pageQuerySchema.extend({
  scope: z.enum(['assigned', 'admin']).default('assigned'),
  status: reviewStatusSchema.optional(),
});
export type ReviewsQuery = z.infer<typeof reviewsQuerySchema>;

export const reviewSchema = z.strictObject({
  id: idSchema,
  articleId: idSchema,
  articleVersion: versionSchema,
  verifierId: idSchema,
  status: reviewStatusSchema,
  comments: z.string().optional(),
  assignedAt: isoDateSchema,
  decidedAt: isoDateSchema.optional(),
});
export type Review = z.infer<typeof reviewSchema>;

export const reviewHistoryItemSchema = reviewSchema.omit({ articleId: true, verifierId: true });
export type ReviewHistoryItem = z.infer<typeof reviewHistoryItemSchema>;
