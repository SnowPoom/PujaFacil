import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerOrderRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Antony', milestone: 'A4' }, [
    'GET /api/commercial/orders',
    'GET /api/commercial/orders/:id',
    'GET /api/commercial/admin/orders',
    'POST /api/commercial/orders/:id/actions',
  ]);
}
