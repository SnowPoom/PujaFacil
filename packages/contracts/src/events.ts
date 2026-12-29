import { z } from 'zod';
import {
  articleStatusSchema,
  auctionStatusSchema,
  deliveryStatusSchema,
  idSchema,
  isoDateSchema,
  moneySchema,
  paymentOrderStatusSchema,
  roleSchema,
  serviceNameSchema,
  userStatusSchema,
} from './common.js';

/** Eventos internos entre servicios. No se copian tal cual al navegador. */

const detailValueSchema = z.union([z.string().max(120), z.number(), z.boolean()]);

/** Registro de auditoría. `detail` solo admite valores cortos y planos: nunca PII, tokens ni texto libre. */
export const auditRecordSchema = z.strictObject({
  eventId: z.uuid(),
  source: serviceNameSchema,
  actorId: idSchema.optional(),
  action: z.string().regex(/^[A-Z][A-Z0-9_]{2,59}$/),
  resourceType: z.string().min(1).max(60),
  resourceId: idSchema.optional(),
  result: z.enum(['EXITO', 'DENEGADO', 'ERROR']),
  reasonCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,59}$/).optional(),
  correlationId: z.string().min(1).max(64),
  occurredAt: isoDateSchema,
  detail: z.record(z.string().max(60), detailValueSchema).optional(),
});
export type AuditRecord = z.infer<typeof auditRecordSchema>;

/** Evidencia de puja firmada en origen (ECDSA P-256) y en recepción (Ed25519). */
export const bidEvidenceSchema = z.strictObject({
  origin: z.strictObject({
    payload: z.string().min(1),
    signature: z.string().min(1),
    keyId: idSchema,
    publicKey: z.record(z.string(), z.unknown()),
  }),
  receipt: z.strictObject({
    payload: z.string().min(1),
    signature: z.string().min(1),
    keyId: idSchema,
  }),
  operationId: idSchema,
});

/** Catálogo cerrado: tipo de evento → esquema del payload. */
export const eventPayloadSchemas = {
  'identity.account.changed': z.strictObject({
    userId: idSchema,
    status: userStatusSchema,
    authVersion: z.number().int().nonnegative(),
    roles: z.array(roleSchema),
    sid: idSchema.optional(),
  }),
  /**
   * Correo transaccional. Viaja solo por el exchange privado de correo y siempre cifrado para el receptor:
   * el broker y el outbox nunca ven destino ni enlace en claro. Christian y Kevin acuerdan el contenido cifrado.
   */
  'identity.mail.requested': z.strictObject({
    ciphertext: z.string().min(1),
    keyId: idSchema,
    expiresAt: isoDateSchema,
  }),
  'commercial.article.reviewed': z.strictObject({
    userId: idSchema,
    articleId: idSchema,
    status: articleStatusSchema,
  }),
  'commercial.auction.changed': z.strictObject({
    auctionId: idSchema,
    status: auctionStatusSchema,
    version: z.number().int().nonnegative(),
    recipients: z.array(idSchema),
  }),
  'commercial.bid.accepted': z.strictObject({
    auctionId: idSchema,
    alias: z.string().min(1).max(60),
    amount: moneySchema,
    bidCount: z.number().int().nonnegative(),
    version: z.number().int().nonnegative(),
    notifyUserIds: z.array(idSchema),
  }),
  'commercial.award.created': z.strictObject({
    auctionId: idSchema,
    orderId: idSchema,
    winnerId: idSchema,
    loserIds: z.array(idSchema),
  }),
  'commercial.payment.changed': z.strictObject({
    auctionId: idSchema,
    orderId: idSchema,
    userId: idSchema,
    status: paymentOrderStatusSchema,
  }),
  'commercial.delivery.changed': z.strictObject({
    auctionId: idSchema,
    userIds: z.array(idSchema),
    status: deliveryStatusSchema,
  }),
  'security.audit.recorded': auditRecordSchema,
  'security.bid.evidence': bidEvidenceSchema,
} as const;

export type EventType = keyof typeof eventPayloadSchemas;
export type EventPayload<T extends EventType> = z.infer<(typeof eventPayloadSchemas)[T]>;

export const eventTypes = Object.keys(eventPayloadSchemas) as EventType[];
export const eventTypeSchema = z.enum(eventTypes);

/** Sobre versionado común a todos los eventos. */
export const eventEnvelopeSchema = z.strictObject({
  eventId: z.uuid(),
  type: eventTypeSchema,
  version: z.literal(1),
  source: serviceNameSchema,
  occurredAt: isoDateSchema,
  correlationId: z.string().min(1).max(64),
  aggregateId: idSchema,
  /** Versión local del agregado, o 0 cuando no aplica. */
  aggregateVersion: z.number().int().nonnegative(),
  payload: z.record(z.string(), z.unknown()),
});

export interface EventEnvelope<T extends EventType = EventType> {
  eventId: string;
  type: T;
  version: 1;
  source: z.infer<typeof serviceNameSchema>;
  occurredAt: string;
  correlationId: string;
  aggregateId: string;
  aggregateVersion: number;
  payload: EventPayload<T>;
}

/** Valida sobre y payload; lanza ZodError si alguno incumple el contrato. */
export function parseEventEnvelope(input: unknown): EventEnvelope {
  const envelope = eventEnvelopeSchema.parse(input);
  const payload = eventPayloadSchemas[envelope.type].parse(envelope.payload);
  return { ...envelope, payload } as EventEnvelope;
}
