import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerAuctionRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Antony', milestone: 'A3' }, [
    'GET /api/commercial/auctions',
    'POST /api/commercial/auctions',
    'GET /api/commercial/auctions/:id',
    'POST /api/commercial/auctions/:id/actions',
    'GET /api/commercial/my/auctions',
    'GET /api/commercial/admin/auctions',
  ]);
}
