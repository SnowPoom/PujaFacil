import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerNotificationRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Kevin', milestone: 'K1' }, [
    'GET /api/messaging/notifications',
    'PATCH /api/messaging/notifications/:id/read',
  ]);
}
