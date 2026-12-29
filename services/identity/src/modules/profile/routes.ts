import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerProfileRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Christian', milestone: 'C2' }, [
    'GET /api/identity/me',
    'PATCH /api/identity/me',
    'POST /api/identity/me/mfa/enroll',
    'POST /api/identity/me/mfa/confirm',
  ]);
  registerPending(app, { owner: 'Christian', milestone: 'C4' }, [
    'POST /api/identity/me/bid-keys',
    'DELETE /api/identity/me/bid-keys/:id',
  ]);
}
