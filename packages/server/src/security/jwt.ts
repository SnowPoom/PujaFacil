import { idSchema, identityRolesSchema } from '@pf/contracts';
import { readFile } from 'node:fs/promises';
import { createLocalJWKSet, createRemoteJWKSet, customFetch, decodeProtectedHeader, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import { HttpError } from '../errors.js';
import { identityUnavailable, type serviceClient } from './service-client.js';

export const IDENTITY_ISSUER = 'pujafacil-identity';
export const API_AUDIENCE = 'pujafacil-api';
export const ACCESS_TOKEN_SECONDS = 300;
export const JWKS_PATH = '/internal/jwks';

const jwtClaims = z.object({
  sub: idSchema,
  sid: idSchema,
  authVersion: z.number().int().nonnegative(),
  roles: identityRolesSchema,
  amr: z.array(z.string().regex(/^[a-z][a-z0-9_-]{0,19}$/)).min(1).max(8),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
}).refine(({ iat, exp }) => exp > iat && exp - iat <= ACCESS_TOKEN_SECONDS);
export type AccessClaims = z.infer<typeof jwtClaims>;

export const unauthenticated = (): HttpError =>
  new HttpError(401, 'UNAUTHENTICATED', 'La sesión no es válida. Inicia sesión para continuar.');

const base64Url = z.string().min(1).max(2048).regex(/^[A-Za-z0-9_-]+$/);
const publicJwks = z.strictObject({
  keys: z.array(z.strictObject({
    kid: idSchema,
    kty: z.literal('RSA'),
    n: base64Url,
    e: base64Url,
    alg: z.literal('RS256').optional(),
    use: z.literal('sig').optional(),
    key_ops: z.tuple([z.literal('verify')]).optional(),
  })).min(1).max(16),
});

/** Identity can validate its own access tokens against mounted public keys without calling itself. */
export function localIdentityJwks(file?: string) {
  let keySet: Promise<ReturnType<typeof createLocalJWKSet>> | undefined;
  const load = async () => {
    if (!file) throw identityUnavailable();
    keySet ??= readFile(file, 'utf8')
      .then((json) => createLocalJWKSet(publicJwks.parse(JSON.parse(json) as unknown)))
      .catch(() => {
        keySet = undefined;
        throw identityUnavailable();
      });
    return keySet;
  };
  const getKey: JWTVerifyGetKey = async (header, token) => (await load())(header, token);
  return Object.assign(getKey, { checkReady: async () => { await load(); } });
}

export function identityJwks(client: ReturnType<typeof serviceClient>): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(JWKS_PATH, client.url), {
    cacheMaxAge: 60_000,
    cooldownDuration: 2_000,
    [customFetch]: async () => {
      try {
        const jwks = await client.request(JWKS_PATH);
        return Response.json(jwks);
      } catch {
        throw identityUnavailable();
      }
    },
  });
}

export async function verifyAccessToken(token: string, getKey: JWTVerifyGetKey): Promise<AccessClaims> {
  if (token.length > 8192) throw unauthenticated();
  try {
    const header = decodeProtectedHeader(token);
    if (header.alg !== 'RS256' || !idSchema.safeParse(header.kid).success) throw unauthenticated();
    const { payload } = await jwtVerify(token, getKey, {
      algorithms: ['RS256'],
      issuer: IDENTITY_ISSUER,
      audience: API_AUDIENCE,
      maxTokenAge: ACCESS_TOKEN_SECONDS,
      requiredClaims: ['exp', 'iat', 'sub', 'sid', 'authVersion', 'roles', 'amr'],
    });
    return jwtClaims.parse(payload);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error instanceof errors.JWKSInvalid || error instanceof errors.JWKSTimeout) throw identityUnavailable();
    if (error instanceof errors.JOSEError || error instanceof z.ZodError) throw unauthenticated();
    throw identityUnavailable();
  }
}
