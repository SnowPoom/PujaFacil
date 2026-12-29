import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerPaymentRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Kevin', milestone: 'K4' }, [
    'POST /api/commercial/orders/:id/checkout',
    'POST /api/commercial/orders/:id/refund',
    'POST /api/commercial/payments/webhook/kushki',
  ]);
}
