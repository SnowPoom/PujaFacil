import type { ServiceName } from '@pf/contracts';
import type { FastifyInstance } from 'fastify';
import { HttpError } from './errors.js';
import { peerName } from './tls.js';

/** Servicios autorizados a llamar a /internal de cada destino, según el contrato REST interno. */
const INTERNAL_CLIENTS: Record<ServiceName, readonly string[]> = {
  identity: ['commercial', 'messaging'],
  commercial: ['identity', 'messaging'],
  messaging: [],
  audit: [],
};

const GATEWAY = 'gateway';
const METRICS_CLIENT = 'prometheus';

export function isPeerAllowed(service: ServiceName, peer: string | null, path: string): boolean {
  if (path.startsWith('/internal/')) return peer !== null && INTERNAL_CLIENTS[service].includes(peer);
  if (path === '/metrics') return peer === METRICS_CLIENT || peer === service;
  if (path.startsWith('/api/') || path === '/ws') return true;
  // Salud: cualquier par interno, pero nunca a través del gateway público.
  return peer !== null && peer !== GATEWAY;
}

/**
 * Segunda barrera además de Traefik: aunque el gateway enrutara por error una ruta interna, su
 * certificado no la autoriza. No reemplaza la autorización de usuario ni la de `serviceClient` (Christian).
 */
export function registerInternalAccess(app: FastifyInstance): void {
  if (!app.pf.config.tlsDirectory) return; // Desarrollo local sin contenedores; producción exige TLS.
  app.addHook('onRequest', async (request) => {
    const path = request.routeOptions.url;
    if (!path || isPeerAllowed(app.pf.config.service, peerName(request), path)) return;
    request.log.warn({ peer: peerName(request), route: path }, 'Cliente interno no autorizado');
    throw new HttpError(403, 'FORBIDDEN', 'No tienes permiso para esta operación.');
  });
}
