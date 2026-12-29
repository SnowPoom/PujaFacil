import { randomUUID } from 'node:crypto';
import type { Registry } from '@prometheus-io/client';
import Fastify, { LogController, type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type { ServiceConfig } from './config.js';
import { registerErrorHandling } from './errors.js';
import { type ReadinessCheck, type ReadinessOptions, registerHealth } from './health.js';
import { registerInternalAccess } from './internal-access.js';
import { createMetricsRegistry, registerObservability } from './observability.js';
import { loadTlsMaterial, serverTlsOptions } from './tls.js';

/** Contexto común de cada servicio, disponible como `app.pf`. */
export interface ServiceContext {
  config: ServiceConfig;
  /** Rutas registradas como `MÉTODO /ruta/:param`; permite contrastarlas con OpenAPI. */
  routes: Set<string>;
  metrics: Registry;
  addReadinessCheck(name: string, check: ReadinessCheck, options?: ReadinessOptions): void;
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
  const checks = new Map<string, { check: ReadinessCheck; critical: boolean }>();
  const routes = new Set<string>();

  const options = {
    // X-Forwarded-* solo es fiable con TLS mutuo, donde el par inmediato es el gateway u otro servicio propio.
    trustProxy: config.tlsDirectory ? (_address: string, hop: number) => hop === 0 : false,
    logger: { level: config.logLevel, base: { service: config.service } },
    genReqId: (request) => correlationIdFrom(request.headers['x-request-id']),
    // El log automático incluye la URL con query (códigos OIDC, tokens); se registra la ruta templada en su lugar.
    logController: new LogController({ disableRequestLogging: true, requestIdLogLabel: 'correlationId' }),
  } satisfies FastifyServerOptions;
  // El tipo de servidor (http o https) no interesa a los módulos: todos reciben la misma interfaz.
  const app = config.tlsDirectory
    ? (Fastify({ ...options, https: serverTlsOptions(loadTlsMaterial(config.tlsDirectory)) }) as unknown as FastifyInstance)
    : Fastify(options);

  app.decorate('pf', {
    config,
    routes,
    metrics: createMetricsRegistry(config.service),
    addReadinessCheck: (name, check, { critical = true } = {}) => checks.set(name, { check, critical }),
  } satisfies ServiceContext);

  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) {
      if (method !== 'HEAD' && method !== 'OPTIONS') routes.add(`${method} ${route.url}`);
    }
  });
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
  });
  registerInternalAccess(app);
  registerErrorHandling(app);
  registerObservability(app);
  registerHealth(app, checks);
  return app;
}
