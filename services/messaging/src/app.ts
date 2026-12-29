import { createServiceApp, registerOpenApi, type ServiceConfig } from '@pf/server';
import type { FastifyInstance } from 'fastify';
import type { Database } from './infrastructure/prisma.js';
import { registerRoomRoutes } from './modules/rooms/routes.js';
import { registerNotificationRoutes } from './modules/notifications/routes.js';
import { registerRealtimeRoutes } from './modules/realtime/routes.js';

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
  registerRoomRoutes(app);
  registerNotificationRoutes(app);
  registerRealtimeRoutes(app);
  return app;
}
