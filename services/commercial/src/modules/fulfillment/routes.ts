import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerFulfillmentRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Antony', milestone: 'A5' }, [
    'GET /api/commercial/deliveries',
    'GET /api/commercial/deliveries/:id',
    'POST /api/commercial/deliveries/:id/actions',
    'POST /api/commercial/deliveries/:id/disputes',
    'POST /api/commercial/disputes/:id/resolve',
  ]);
}
