import { identityAuthorizationSchema, type Actor } from '@pf/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../errors.js';
import { identityJwks, unauthenticated, verifyAccessToken } from './jwt.js';
import { identityUnavailable, serviceClient, ServiceResponseError } from './service-client.js';
import { hasMfa, type ActorRequirements, type SecurityConfig, type SessionAuthorizer } from './types.js';

declare module 'fastify' {
  interface FastifyRequest {
    pfAuthenticate?: () => Promise<Actor | null>;
  }
}

const authorizationEnvelope = z.object({ ok: z.literal(true), data: identityAuthorizationSchema });

function remoteAuthorizer(client: ReturnType<typeof serviceClient>): SessionAuthorizer {
  return async (input, correlationId) => {
    try {
      const response = await client.request('/internal/authorize', { method: 'POST', body: input, correlationId });
      return authorizationEnvelope.parse(response).data;
    } catch (error) {
      if (error instanceof ServiceResponseError && error.status === 401) return null;
      throw identityUnavailable();
    }
  };
}

/** Register at the same scope as the protected routes. The verified actor is cached per request only. */
export function registerSecurity(app: FastifyInstance, config: SecurityConfig = {}): void {
  if (app.pf.config.service === 'identity' && (!config.jwtKey || !config.authorize)) {
    throw new Error('Identity requiere resolución local de claves y sesiones.');
  }
  const client = !config.jwtKey || !config.authorize
    ? serviceClient('identity', config.services ?? app.pf.config)
    : undefined;
  const getKey = config.jwtKey ?? (client && identityJwks(client));
  const authorize = config.authorize ?? (client && remoteAuthorizer(client));
  if (!getKey || !authorize) throw new Error('No se configuró la autorización del servicio.');
  app.decorateRequest('pfAuthenticate');
  app.addHook('onRequest', async (request) => {
    let actor: Promise<Actor | null> | undefined;
    request.pfAuthenticate = () => (actor ??= authenticate(request, getKey, authorize));
  });
}

async function authenticate(
  request: FastifyRequest,
  getKey: NonNullable<SecurityConfig['jwtKey']>,
  authorize: SessionAuthorizer,
): Promise<Actor | null> {
  const header = request.headers.authorization;
  if (header === undefined) return null;
  const bearer = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header);
  if (!bearer?.[1] || (request.raw.headersDistinct?.authorization?.length ?? 0) > 1) throw unauthenticated();
  const claims = await verifyAccessToken(bearer[1], getKey);
  let state;
  try {
    const result = await authorize({ userId: claims.sub, authVersion: claims.authVersion, sid: claims.sid }, request.id);
    state = result === null ? null : identityAuthorizationSchema.parse(result);
  } catch {
    throw identityUnavailable();
  }
  const status = state?.status ?? (state?.active ? 'ACTIVA' : undefined);
  if (!state || state.authVersion !== claims.authVersion ||
    !((status === 'ACTIVA' && state.active) || (status === 'PENDIENTE' && !state.active))) {
    throw unauthenticated();
  }
  return {
    userId: claims.sub,
    sid: claims.sid,
    authVersion: claims.authVersion,
    status,
    roles: state.roles.filter((role) => claims.roles.includes(role)),
    amr: claims.amr,
  };
}

export async function optionalActor(request: FastifyRequest): Promise<Actor | null> {
  if (!request.pfAuthenticate) throw identityUnavailable();
  return request.pfAuthenticate();
}

export async function requireActor(request: FastifyRequest, requirements: ActorRequirements = {}): Promise<Actor> {
  const actor = await optionalActor(request);
  if (!actor) throw unauthenticated();
  if (((requirements.active ?? true) && actor.status !== 'ACTIVA') ||
    (requirements.roles && !requirements.roles.some((role) => actor.roles.includes(role))) ||
    (requirements.privileged && (actor.status !== 'ACTIVA' || !hasMfa(actor)))) {
    throw new HttpError(403, 'FORBIDDEN', 'No tienes permiso para esta operación.');
  }
  return actor;
}
