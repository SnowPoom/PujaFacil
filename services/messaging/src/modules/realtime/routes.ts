import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerRealtimeRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Kevin', milestone: 'K1' }, [
    'GET /ws',
  ]);
}
