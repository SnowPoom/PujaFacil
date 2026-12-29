import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerEvidenceRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Jonathan', milestone: 'J3' }, [
    'GET /api/audit/evidence/:id',
  ]);
}
