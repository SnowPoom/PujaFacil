import { collectDefaultMetrics, Counter, Histogram, Registry } from '@prometheus-io/client';
import type { FastifyInstance, FastifyRequest } from 'fastify';

/** Rutas técnicas consultadas de forma periódica: se registran en debug para no ocultar el tráfico real. */
const PROBE_ROUTES = new Set(['/health', '/ready', '/metrics']);
const DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

/** Ruta templada (`/api/x/:id`): nunca la URL real, que contiene identificadores y query strings. */
const routeOf = (request: FastifyRequest) => request.routeOptions.url ?? 'unmatched';

export function createMetricsRegistry(service: string): Registry {
  const registry = new Registry();
  registry.setDefaultLabels({ service });
  collectDefaultMetrics({ register: registry });
  return registry;
}

/** Log por petición, contadores, histograma de duración y /metrics. */
export function registerObservability(app: FastifyInstance): void {
  const registry = app.pf.metrics;
  const labelNames = ['method', 'route', 'status'] as const;
  const requests = new Counter({
    name: 'http_requests_total',
    help: 'Peticiones HTTP atendidas',
    labelNames,
    registers: [registry],
  });
  const errors = new Counter({
    name: 'http_request_errors_total',
    help: 'Peticiones HTTP que terminaron en error del servidor (5xx)',
    labelNames,
    registers: [registry],
  });
  const duration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'Duración de las peticiones HTTP en segundos',
    labelNames,
    buckets: DURATION_BUCKETS,
    registers: [registry],
  });

  app.addHook('onResponse', async (request, reply) => {
    const route = routeOf(request);
    const labels = { method: request.method, route, status: String(reply.statusCode) };
    const seconds = reply.elapsedTime / 1000;
    requests.inc(labels);
    duration.observe(labels, seconds);
    if (reply.statusCode >= 500) errors.inc(labels);

    const entry = { ...labels, status: reply.statusCode, durationMs: Math.round(reply.elapsedTime) };
    if (PROBE_ROUTES.has(route)) request.log.debug(entry, 'request');
    else request.log.info(entry, 'request');
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', registry.contentType);
    return registry.metrics();
  });
}
