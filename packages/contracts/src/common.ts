import { z } from 'zod';

/** Tipos transversales del contrato 2B. Los nombres y valores son exactos: no cambiarlos de forma unilateral. */

export const serviceNameSchema = z.enum(['identity', 'commercial', 'messaging', 'audit']);
export type ServiceName = z.infer<typeof serviceNameSchema>;

export const roleSchema = z.enum(['COMPRADOR', 'VENDEDOR', 'VERIFICADOR', 'ADMIN_SUBASTAS', 'AUDITOR']);
export type Role = z.infer<typeof roleSchema>;

export const userStatusSchema = z.enum(['PENDIENTE', 'ACTIVA', 'SUSPENDIDA', 'CERRADA']);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const articleStatusSchema = z.enum([
  'BORRADOR',
  'PENDIENTE_REVISION',
  'REQUIERE_CORRECCIONES',
  'APROBADO',
  'RECHAZADO',
  'ASOCIADO_SUBASTA',
  'ARCHIVADO',
]);
export type ArticleStatus = z.infer<typeof articleStatusSchema>;

export const reviewStatusSchema = z.enum(['PENDIENTE', 'APROBADO', 'RECHAZADO', 'REQUIERE_CORRECCIONES']);
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;

export const fileStatusSchema = z.enum(['CUARENTENA', 'DISPONIBLE', 'APROBADO', 'COMPROMETIDO', 'RECHAZADO']);
export type FileStatus = z.infer<typeof fileStatusSchema>;

export const fileKindSchema = z.enum(['IDENTIDAD', 'FOTO', 'CERTIFICADO']);
export type FileKind = z.infer<typeof fileKindSchema>;

export const auctionStatusSchema = z.enum([
  'BORRADOR',
  'PROGRAMADA',
  'ACTIVA',
  'SUSPENDIDA',
  'CERRADA_SIN_OFERTAS',
  'ADJUDICADA',
  'PENDIENTE_PAGO',
  'PAGADA',
  'CANCELADA',
  'FINALIZADA',
]);
export type AuctionStatus = z.infer<typeof auctionStatusSchema>;

export const awardStatusSchema = z.enum(['ADJUDICADA', 'CANCELADA', 'COMPLETADA']);
export type AwardStatus = z.infer<typeof awardStatusSchema>;

export const paymentOrderStatusSchema = z.enum([
  'PENDIENTE',
  'EN_PROCESO',
  'CONFIRMADO',
  'FALLIDO',
  'VENCIDO',
  'REEMBOLSADO',
  'ANULADO',
]);
export type PaymentOrderStatus = z.infer<typeof paymentOrderStatusSchema>;

export const deliveryStatusSchema = z.enum([
  'PENDIENTE_COORDINACION',
  'ENTREGA_PROGRAMADA',
  'ENTREGADO_CASA',
  'ENTREGADO_COMPRADOR',
  'INCIDENCIA',
  'COMPLETADO',
]);
export type DeliveryStatus = z.infer<typeof deliveryStatusSchema>;

export const disputeStatusSchema = z.enum(['ABIERTA', 'RESUELTA']);
export type DisputeStatus = z.infer<typeof disputeStatusSchema>;

/**
 * Identificador opaco. Los datos nuevos usan UUID, pero los fixtures del 1B conservan su CUID,
 * por lo que aquí no se exige un formato concreto.
 */
export const idSchema = z.string().min(1).max(64);

/** Fecha ISO 8601 en UTC. */
export const isoDateSchema = z.iso.datetime();

/** Importe USD como cadena con dos decimales, equivalente a Decimal(12,2). Nunca number. */
export const moneySchema = z.string().regex(/^(0|[1-9]\d{0,9})\.\d{2}$/, 'Importe con dos decimales');

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiFailure {
  ok: false;
  error: { code: string; message: string };
}

export type ApiResult<T> = ApiSuccess<T> | ApiFailure;

/** Identidad autenticada. Siempre la obtiene el guard del servidor; nunca se acepta desde el body. */
export interface Actor {
  userId: string;
  status: UserStatus;
  roles: Role[];
  authVersion: number;
  sid: string;
  amr: string[];
}
