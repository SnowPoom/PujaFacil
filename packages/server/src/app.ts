import { randomUUID } from 'node:crypto';
import Fastify, { LogController, type FastifyInstance } from 'fastify';
import type { ServiceConfig } from './config.js';
import { registerErrorHandling } from './errors.js';
import { registerHealth, type ReadinessCheck } from './health.js';

/** Contexto común de cada servicio, disponible como `app.pf`. */
export interface ServiceContext {
  config: ServiceConfig;
  /** Rutas registradas como `MÉTODO /ruta/:param`; permite contrastarlas con OpenAPI. */
  routes: Set<string>;
  addReadinessCheck(name: string, check: ReadinessCheck): void;
}

declare module 'fastify' {
  interface FastifyInstance {
    pf: ServiceContext;
  }
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** Conserva el X-Request-Id recibido solo si es inofensivo para logs; en otro caso genera uno. */
export function correlationIdFrom(header: string | string[] | undefined): string {
  return typeof header === 'string' && REQUEST_ID_PATTERN.test(header) ? header : randomUUID();
}

/** Crea la instancia Fastify base. Cada servicio registra después, de forma explícita, sus módulos. */
export function createServiceApp(config: ServiceConfig): FastifyInstance {
  const checks = new Map<string, ReadinessCheck>();
  const routes = new Set<string>();

  const app = Fastify({
    logger: { level: config.logLevel, base: { service: config.service } },
    genReqId: (request) => correlationIdFrom(request.headers['x-request-id']),
    // El log automático incluye la URL con query (códigos OIDC, tokens); se registra la ruta templada en su lugar.
    logController: new LogController({ disableRequestLogging: true, requestIdLogLabel: 'correlationId' }),
  });

  app.decorate('pf', {
    config,
    routes,
    addReadinessCheck: (name, check) => checks.set(name, check),
  } satisfies ServiceContext);

  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) {
      if (method !== 'HEAD' && method !== 'OPTIONS') routes.add(`${method} ${route.url}`);
    }
  });
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });
  app.addHook('onResponse', async (request, reply) => {
    request.log.info(
      { method: request.method, route: request.routeOptions.url ?? 'unmatched', status: reply.statusCode },
      'request',
    );
  });

  registerErrorHandling(app);
  registerHealth(app, checks);
  return app;
}
