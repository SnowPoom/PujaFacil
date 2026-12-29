import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerAlertRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Jonathan', milestone: 'J4' }, [
    'GET /api/audit/alerts',
  ]);
}
