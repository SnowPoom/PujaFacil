import { type Broker, createServiceApp, registerOpenApi, type ServiceConfig } from '@pf/server';
import type { FastifyInstance } from 'fastify';
import type { Database } from './infrastructure/prisma.js';
import { registerEventRoutes } from './modules/events/routes.js';
import { registerEvidenceRoutes } from './modules/evidence/routes.js';
import { registerAlertRoutes } from './modules/alerts/routes.js';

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
  // Sin broker, Audit no recibe evidencias: para este servicio es una dependencia crítica.
  app.pf.addReadinessCheck('broker', async () => {
    if (!broker?.isConnected()) throw new Error('BROKER_UNAVAILABLE');
  });
  app.addHook('onClose', async () => {
    await broker?.close();
    await database.$disconnect();
  });

  await registerOpenApi(app, openApiFile);
  registerEventRoutes(app);
  registerEvidenceRoutes(app);
  registerAlertRoutes(app);
  return app;
}
