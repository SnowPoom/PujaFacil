import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerAdminRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Christian', milestone: 'C3' }, [
    'GET /api/identity/admin/users',
    'GET /api/identity/admin/users/:id/document',
    'POST /api/identity/admin/users/:id/review',
    'POST /api/identity/admin/users/:id/status',
    'POST /api/identity/admin/users/:id/roles',
  ]);
}
