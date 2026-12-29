import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerArticleRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Leonel', milestone: 'L2' }, [
    'GET /api/commercial/articles',
    'POST /api/commercial/articles',
    'GET /api/commercial/articles/:id',
    'PATCH /api/commercial/articles/:id',
    'DELETE /api/commercial/articles/:id',
    'POST /api/commercial/articles/:id/submit',
    'GET /api/commercial/public/articles',
    'GET /api/commercial/public/articles/:id',
  ]);
}
