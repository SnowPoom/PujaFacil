import type { FastifyInstance, HTTPMethods } from 'fastify';
import { failure } from './errors.js';

export interface PendingInfo {
  owner: string;
  /** Hito del cronograma en el que se reemplaza el stub. */
  milestone: string;
}

/**
 * Registra stubs que responden 501 mientras el propietario implementa la ruta.
 * No simulan datos. En producción el servicio se niega a arrancar si queda alguno,
 * salvo que ALLOW_PENDING_ROUTES=true lo habilite para una integración parcial.
 */
export function registerPending(app: FastifyInstance, info: PendingInfo, routes: readonly string[]): void {
  if (routes.length > 0 && !app.pf.config.allowPendingRoutes) {
    throw new Error(`Rutas pendientes en un build de producción (${info.owner} ${info.milestone}): ${routes.join(', ')}`);
  }
  for (const route of routes) {
    const [method, url] = route.split(' ') as [HTTPMethods, string];
    app.route({
      method,
      url,
      handler: (_request, reply) =>
        reply.code(501).send(failure('NOT_IMPLEMENTED', `Pendiente: ${info.owner}, hito ${info.milestone}.`)),
    });
  }
}
