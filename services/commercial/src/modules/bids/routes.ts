import { registerPending } from '@pf/server';
import type { FastifyInstance } from 'fastify';

export function registerBidRoutes(app: FastifyInstance): void {
  registerPending(app, { owner: 'Kevin', milestone: 'K2' }, [
    'POST /api/commercial/auctions/:id/bids',
    'GET /api/commercial/auctions/:id/bids',
    'GET /api/commercial/my/bids',
    'GET /api/commercial/my/bid-operations/:requestId',
  ]);
}
