import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerEventRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Jonathan', milestone: 'J3' }, [
    'GET /api/audit/events',
  ]);
}
