import { createServiceApp, registerOpenApi, type ServiceConfig } from '@pf/server';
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
}

export const openApiFile = new URL('../openapi.yaml', import.meta.url);

/** Construye la aplicación sin escuchar en un puerto, de modo que las pruebas puedan usar `inject`. */
export async function buildApp({ config, database }: AppDependencies): Promise<FastifyInstance> {
  const app = createServiceApp(config);
  app.pf.addReadinessCheck('database', async () => {
    await database.$queryRaw`SELECT 1`;
  });
  app.addHook('onClose', () => database.$disconnect());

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
