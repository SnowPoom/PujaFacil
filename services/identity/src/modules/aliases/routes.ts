import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerAliasRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Christian', milestone: 'C4' }, [
    'POST /api/identity/admin/aliases/reveal',
    'POST /api/identity/admin/aliases/:grantId/close',
  ]);
}
