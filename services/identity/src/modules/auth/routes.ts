import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerAuthRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Christian', milestone: 'C1' }, [
    'POST /api/identity/auth/register',
  ]);
  registerPending(app, { owner: 'Christian', milestone: 'C2' }, [
    'POST /api/identity/auth/login',
    'POST /api/identity/auth/mfa/verify',
    'POST /api/identity/auth/refresh',
    'POST /api/identity/auth/logout',
    'GET /api/identity/auth/oidc/start',
    'GET /api/identity/auth/oidc/callback',
  ]);
  registerPending(app, { owner: 'Christian', milestone: 'C3' }, [
    'POST /api/identity/auth/forgot',
    'POST /api/identity/auth/reset',
    'POST /api/identity/auth/verify-email',
    'POST /api/identity/auth/resend-verification',
  ]);
}
