import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerReviewRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Antony', milestone: 'A2' }, [
    'POST /api/commercial/reviews',
    'GET /api/commercial/reviews',
    'GET /api/commercial/reviews/:id',
    'POST /api/commercial/reviews/:id/decision',
    'GET /api/commercial/articles/:id/reviews',
  ]);
}
