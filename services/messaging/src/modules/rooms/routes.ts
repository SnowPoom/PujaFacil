import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerRoomRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Kevin', milestone: 'K1' }, [
    'GET /api/messaging/rooms',
    'GET /api/messaging/rooms/:id/messages',
    'POST /api/messaging/rooms/private',
    'POST /api/messaging/rooms/:id/messages/:messageId/hide',
  ]);
}
