import { z } from 'zod';
import { idSchema, isoDateSchema, pageQuerySchema, roleSchema, userStatusSchema } from './common.js';

export const identityEmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const identityNameSchema = z.string().trim().min(3).max(100);
export const cedulaSchema = z.string().regex(/^\d{10}$/);
export const identityPhoneSchema = z.string().trim().min(7).max(25).regex(/^\+?[\d ()-]+$/);
export const identityAddressSchema = z.string().trim().min(3).max(250);
export const termsVersionSchema = z.string().min(1).max(32).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
export const identityPasswordSchema = z.string().max(128).refine(
  (password) => {
    const length = [...password].length;
    return length >= 15 && length <= 64;
  },
  'Usa entre 15 y 64 caracteres.',
);

const distinctRoles = <T extends string>(roles: T[]): boolean => new Set(roles).size === roles.length;
const commercialRoleSchema = roleSchema.extract(['COMPRADOR', 'VENDEDOR']);
export const identityRolesSchema = z.array(roleSchema).max(2).refine(
  (roles) => roles.length < 2 || (distinctRoles(roles) && roles.every((role) => commercialRoleSchema.safeParse(role).success)),
  'Solo COMPRADOR y VENDEDOR pueden coexistir en una cuenta.',
);
export const identityRegistrationRolesSchema = z.array(commercialRoleSchema).min(1).max(2).refine(distinctRoles);

/** Campos multipart después de decodificar roles y aceptación. El binario se valida en el servicio. */
export const identityRegisterSchema = z.strictObject({
  nombreCompleto: identityNameSchema,
  email: identityEmailSchema,
  password: identityPasswordSchema,
  cedula: cedulaSchema,
  telefono: identityPhoneSchema.optional(),
  direccion: identityAddressSchema.optional(),
  roles: identityRegistrationRolesSchema,
  acceptTerms: z.literal(true),
  termsVersion: termsVersionSchema,
});
export const identityRegisteredSchema = z.strictObject({ id: idSchema, status: z.literal('PENDIENTE') });
export type IdentityRegister = z.infer<typeof identityRegisterSchema>;
export type IdentityRegistered = z.infer<typeof identityRegisteredSchema>;

export const userSelfSchema = z.strictObject({
  id: idSchema,
  roles: identityRolesSchema,
  status: userStatusSchema,
  nombreCompleto: identityNameSchema,
  email: identityEmailSchema,
  telefono: identityPhoneSchema.optional(),
  direccion: identityAddressSchema.optional(),
});
export type UserSelf = z.infer<typeof userSelfSchema>;
export const identityProfilePatchSchema = z.strictObject({
  telefono: identityPhoneSchema.optional(),
  direccion: identityAddressSchema.optional(),
}).refine((profile) => profile.telefono !== undefined || profile.direccion !== undefined);
export type IdentityProfilePatch = z.infer<typeof identityProfilePatchSchema>;

export const mfaCodeSchema = z.string().regex(/^\d{6}$/);
export const identityLoginSchema = z.strictObject({
  email: identityEmailSchema,
  password: z.string().min(1).max(256),
  mfaCode: mfaCodeSchema.optional(),
});
export const identityMfaVerifySchema = z.strictObject({ challengeId: idSchema, code: mfaCodeSchema });
export const identityAccessSchema = z.strictObject({
  accessToken: z.string().min(1).max(8192),
  user: userSelfSchema,
});
const identityMfaChallengeSchema = z.strictObject({ mfaRequired: z.literal(true), challengeId: idSchema });
export const identityLoginResultSchema = z.union([identityAccessSchema, identityMfaChallengeSchema]);
export const identityLogoutSchema = z.strictObject({ loggedOut: z.literal(true) });
export type IdentityLogin = z.infer<typeof identityLoginSchema>;
export type IdentityAccess = z.infer<typeof identityAccessSchema>;
export type IdentityLoginResult = z.infer<typeof identityLoginResultSchema>;
export type IdentityMfaChallenge = z.infer<typeof identityMfaChallengeSchema>;

const opaqueToken = z.string().min(20).max(256).regex(/^[A-Za-z0-9_-]+$/);
export const identityEmailRequestSchema = z.strictObject({ email: identityEmailSchema });
export const identityTokenRequestSchema = z.strictObject({ token: opaqueToken });
export const identityResetSchema = identityTokenRequestSchema.extend({ password: identityPasswordSchema });
export const identityConfirmationSchema = z.strictObject({ message: z.string().min(1).max(250) });
export const identityOidcCallbackSchema = z.object({ code: z.string().min(1).max(2048), state: opaqueToken });

const reasonCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_]{2,59}$/);
export const identityUsersQuerySchema = pageQuerySchema.extend({ status: userStatusSchema.optional() });
export const identityUserSummarySchema = z.strictObject({
  id: idSchema,
  status: userStatusSchema,
  roles: identityRolesSchema,
});
export const identityReviewTicketSchema = opaqueToken;
export const identityReviewTicketHeader = 'x-review-ticket';
export const identityAccountReviewSchema = z.strictObject({
  reviewTicket: identityReviewTicketSchema,
  outcome: z.enum(['APROBADA', 'RECHAZADA']),
  reason: reasonCodeSchema,
});
export const identityAccountStatusSchema = z.strictObject({ status: userStatusSchema, reason: reasonCodeSchema });
export const identityAccountRolesSchema = z.strictObject({
  roles: identityRolesSchema.min(1),
  reason: reasonCodeSchema,
});
export const identityRevealSchema = z.strictObject({
  auctionId: idSchema,
  alias: z.string().min(1).max(60),
  reason: reasonCodeSchema,
  mfaCode: mfaCodeSchema,
});
export const identityRevealResultSchema = z.strictObject({
  grantId: idSchema,
  expiresAt: isoDateSchema,
  identity: userSelfSchema.pick({ id: true, nombreCompleto: true, email: true }),
});
export const identityRevealCloseSchema = z.strictObject({ closed: z.literal(true) });

const p256Coordinate = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const bidPublicKeySchema = z.strictObject({
  kty: z.literal('EC'),
  crv: z.literal('P-256'),
  x: p256Coordinate,
  y: p256Coordinate,
  ext: z.literal(true).optional(),
  key_ops: z.tuple([z.literal('verify')]).optional(),
});
export const identityBidKeyRegisterSchema = z.strictObject({ publicKey: bidPublicKeySchema });
export const identityBidKeyRegisteredSchema = z.strictObject({ keyId: idSchema });
export const identityBidKeyRevokedSchema = z.strictObject({ revoked: z.literal(true) });
export const identityMfaEnrollSchema = z.strictObject({ password: z.string().min(1).max(256) });
export const identityMfaEnrollmentSchema = z.strictObject({ secret: z.string().min(16).max(128), uri: z.string().max(512) });
export const identityMfaConfirmSchema = z.strictObject({ code: mfaCodeSchema });
export const identityMfaConfirmedSchema = z.strictObject({ enabled: z.literal(true) });

export const identityAuthorizeSchema = z.strictObject({
  userId: idSchema,
  authVersion: z.number().int().nonnegative(),
  sid: idSchema,
  // This list describes acceptable roles for a route rather than the roles on one account.
  requiredRoles: z.array(roleSchema).max(5).refine(distinctRoles).optional(),
});
export const identityAuthorizationSchema = z.strictObject({
  active: z.boolean(),
  roles: identityRolesSchema,
  authVersion: z.number().int().nonnegative(),
  // El estado distingue una sesión pendiente válida de una cuenta suspendida.
  status: userStatusSchema.optional(),
});
export type IdentityAuthorize = z.infer<typeof identityAuthorizeSchema>;
export type IdentityAuthorization = z.infer<typeof identityAuthorizationSchema>;
export const identityRolesResultSchema = identityUserSummarySchema.omit({ id: true });
export const identityAliasesSchema = z.strictObject({
  auctionId: idSchema,
  userIds: z.array(idSchema).max(100),
});
export const identityAliasesResultSchema = z.strictObject({
  aliases: z.array(z.strictObject({ userId: idSchema, alias: z.string().min(1).max(60) })).max(100),
});
export const identityInternalBidKeySchema = z.strictObject({
  userId: idSchema,
  publicKey: bidPublicKeySchema,
  status: z.enum(['ACTIVA', 'REVOCADA']),
});
