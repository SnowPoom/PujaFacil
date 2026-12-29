import { createServiceApp, registerOpenApi, type ServiceConfig } from '@pf/server';
import type { FastifyInstance } from 'fastify';
import type { Database } from './infrastructure/prisma.js';
import { registerAuthRoutes } from './modules/auth/routes.js';
import { registerProfileRoutes } from './modules/profile/routes.js';
import { registerAdminRoutes } from './modules/admin/routes.js';
import { registerAliasRoutes } from './modules/aliases/routes.js';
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
  registerAuthRoutes(app);
  registerProfileRoutes(app);
  registerAdminRoutes(app);
  registerAliasRoutes(app);
  registerInternalRoutes(app);
  return app;
}
