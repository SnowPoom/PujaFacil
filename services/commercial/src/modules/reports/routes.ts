import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerReportRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Antony', milestone: 'A5' }, [
    'GET /api/commercial/admin/summary',
    'GET /api/commercial/admin/reports',
  ]);
}
