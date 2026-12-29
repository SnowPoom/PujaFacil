import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerFileRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Christian', milestone: 'C5' }, [
    'POST /api/commercial/articles/:id/files',
    'DELETE /api/commercial/articles/:id/files/:fileId',
    'GET /api/commercial/files/:id',
  ]);
}
