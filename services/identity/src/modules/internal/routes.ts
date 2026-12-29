import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerInternalRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Christian', milestone: 'C2' }, [
    'POST /internal/authorize',
    'GET /internal/users/:id/roles',
  ]);
  registerPending(app, { owner: 'Christian', milestone: 'C4' }, [
    'POST /internal/aliases',
    'GET /internal/bid-keys/:id',
  ]);
}
