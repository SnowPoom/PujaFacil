import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerInternalRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Antony', milestone: 'A2' }, [
    'POST /internal/rooms/authorize',
  ]);
  registerPending(app, { owner: 'Antony', milestone: 'A3' }, [
    'GET /internal/auctions/:id/summary',
  ]);
  registerPending(app, { owner: 'Antony', milestone: 'A5' }, [
    'GET /internal/users/:id/obligations',
  ]);
}
