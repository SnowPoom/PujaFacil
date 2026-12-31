import { type Broker, createServiceApp, registerOpenApi, type ServiceConfig } from '@pf/server';
import { registerSecurity } from '@pf/server/security/guards';
import { localIdentityJwks } from '@pf/server/security/jwt';
import type { FastifyInstance } from 'fastify';
import type { Database } from './infrastructure/prisma.js';
import { identityAccountsConfig } from './modules/accounts/config.js';
import { localSessionAuthorizer } from './modules/accounts/repository.js';
import { registerAccountRoutes } from './modules/accounts/routes.js';
import { createAccountsService } from './modules/accounts/service.js';
import { registerAuthRoutes } from './modules/auth/routes.js';
import { registerProfileRoutes } from './modules/profile/routes.js';
import { registerAdminRoutes } from './modules/admin/routes.js';
import { registerAliasRoutes } from './modules/aliases/routes.js';
import { registerInternalRoutes } from './modules/internal/routes.js';

export interface AppDependencies {
  config: ServiceConfig;
  database: Database;
  /** null en desarrollo sin RabbitMQ. */
  broker: Broker | null;
  /** Defaults to the process configuration. Tests can provide isolated mounts and storage. */
  environment?: NodeJS.ProcessEnv;
}

export const openApiFile = new URL('../openapi.yaml', import.meta.url);

/** Construye la aplicación sin escuchar en un puerto, de modo que las pruebas puedan usar `inject`. */
export async function buildApp({ config, database, broker, environment = process.env }: AppDependencies): Promise<FastifyInstance> {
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
  const accounts = identityAccountsConfig({ ...environment, NODE_ENV: config.env });
  const jwks = localIdentityJwks(environment.IDENTITY_ACCESS_JWKS_FILE);
  app.pf.addReadinessCheck('identityKeys', async () => { accounts.encryption(); });
  app.pf.addReadinessCheck('identityDocuments', accounts.storage.checkReady);
  app.pf.addReadinessCheck('identityJwks', jwks.checkReady);
  registerSecurity(app, {
    jwtKey: jwks,
    authorize: localSessionAuthorizer(database),
  });
  await registerAccountRoutes(app, createAccountsService(database, accounts));
  registerAuthRoutes(app);
  registerProfileRoutes(app);
  registerAdminRoutes(app);
  registerAliasRoutes(app);
  registerInternalRoutes(app);
  return app;
}
