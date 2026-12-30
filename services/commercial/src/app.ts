import { type Broker, createServiceApp, registerOpenApi, type ServiceConfig } from '@pf/server';
import type { FastifyInstance } from 'fastify';
import type { Database } from './infrastructure/prisma.js';
import { registerArticleRoutes } from './modules/articles/routes.js';
import { registerFileRoutes } from './modules/files/routes.js';
import { registerReviewRoutes } from './modules/reviews/routes.js';
import { registerAuctionRoutes } from './modules/auctions/routes.js';
import { registerBidRoutes } from './modules/bids/routes.js';
import { registerOrderRoutes } from './modules/orders/routes.js';
import { registerPaymentRoutes } from './modules/payments/routes.js';
import { registerFulfillmentRoutes } from './modules/fulfillment/routes.js';
import { registerReportRoutes } from './modules/reports/routes.js';
import { registerInternalRoutes } from './modules/internal/routes.js';

export interface AppDependencies {
  config: ServiceConfig;
  database: Database;
  /** null en desarrollo sin RabbitMQ. */
  broker: Broker | null;
}

export const openApiFile = new URL('../openapi.yaml', import.meta.url);

/** Construye la aplicación sin escuchar en un puerto, de modo que las pruebas puedan usar `inject`. */
export async function buildApp({ config, database, broker }: AppDependencies): Promise<FastifyInstance> {
  const app = createServiceApp(config);
  app.pf.addReadinessCheck('database', async () => {
    await database.$queryRaw`SELECT 1`;
  });
  // No es crítica: con el broker caído las operaciones continúan y los eventos esperan en el outbox.
  app.pf.addReadinessCheck(
    'broker',
    async () => {
      if (!broker?.isConnected()) throw new Error('BROKER_UNAVAILABLE');
    },
    { critical: false },
  );
  app.addHook('onClose', async () => {
    await broker?.close();
    await database.$disconnect();
  });

  await registerOpenApi(app, openApiFile);
  registerArticleRoutes(app);
  registerFileRoutes(app);
  registerReviewRoutes(app);
  registerAuctionRoutes(app);
  registerBidRoutes(app);
  registerOrderRoutes(app);
  registerPaymentRoutes(app);
  registerFulfillmentRoutes(app);
  registerReportRoutes(app);
  registerInternalRoutes(app);
  return app;
}
