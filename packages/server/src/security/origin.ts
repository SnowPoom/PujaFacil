import type { FastifyRequest } from 'fastify';
import { HttpError } from '../errors.js';

/** Require the canonical configured origin on state-changing browser requests. */
export function requireSameOrigin(request: FastifyRequest, publicOrigin = request.server.pf.config.publicOrigin): void {
  if (request.headers.origin !== new URL(publicOrigin).origin) {
    throw new HttpError(403, 'FORBIDDEN', 'El origen de la solicitud no está autorizado.');
  }
}
