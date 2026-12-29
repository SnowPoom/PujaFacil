import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  appendAuditEvent,
  appendEvent,
  backoffMs,
  createServiceApp,
  isPeerAllowed,
  loadServiceConfig,
  type OutboxTransaction,
} from '../src/index.js';

const url = 'postgresql://u:p@db:5432/x';
const secureUrl = `${url}?sslmode=require&sslcert=/tls/ca.crt&sslaccept=strict`;
const production = {
  NODE_ENV: 'production',
  TLS_DIRECTORY: '/tls',
  IDENTITY_DATABASE_URL: secureUrl,
  IDENTITY_BROKER_URL: 'amqps://pf_identity:clave@rabbitmq:5671/pujafacil',
};

describe('configuración segura en producción', () => {
  it('acepta canales cifrados y obtiene el usuario del broker', () => {
    expect(loadServiceConfig('identity', production).broker?.username).toBe('pf_identity');
  });

  it('solo admite stubs y Swagger si se habilitan de forma explícita', () => {
    expect(loadServiceConfig('identity', production)).toMatchObject({
      allowPendingRoutes: false,
      swaggerEnabled: false,
    });
    const enabled = { ...production, ALLOW_PENDING_ROUTES: 'true' };
    expect(loadServiceConfig('identity', enabled).allowPendingRoutes).toBe(true);
  });

  it.each([
    ['sin certificados', { TLS_DIRECTORY: undefined }, /TLS_DIRECTORY/],
    ['broker sin TLS', { IDENTITY_BROKER_URL: 'amqp://a:b@rabbitmq/x' }, /amqps/],
    ['BD sin TLS', { IDENTITY_DATABASE_URL: url }, /sslmode/],
    ['BD sin verificar el certificado', { IDENTITY_DATABASE_URL: `${url}?sslmode=require` }, /sslaccept/],
  ])('no arranca: %s', (_case, change, message) => {
    expect(() => loadServiceConfig('identity', { ...production, ...change })).toThrow(message);
  });
});

describe('acceso entre componentes', () => {
  it('limita /internal a los servicios del contrato', () => {
    expect(isPeerAllowed('identity', 'commercial', '/internal/authorize')).toBe(true);
    expect(isPeerAllowed('identity', 'audit', '/internal/authorize')).toBe(false);
    expect(isPeerAllowed('identity', null, '/internal/authorize')).toBe(false);
    expect(isPeerAllowed('audit', 'identity', '/internal/x')).toBe(false);
  });

  it('niega al gateway toda ruta que no sea pública', () => {
    for (const path of ['/internal/authorize', '/metrics', '/health', '/ready']) {
      expect(isPeerAllowed('identity', 'gateway', path)).toBe(false);
    }
    expect(isPeerAllowed('identity', 'gateway', '/api/identity/me')).toBe(true);
    expect(isPeerAllowed('identity', 'prometheus', '/metrics')).toBe(true);
  });
});

describe('métricas', () => {
  let app: FastifyInstance;
  afterEach(() => app.close());

  it('agrupa por ruta templada, sin identificadores ni query strings', async () => {
    app = createServiceApp(
      loadServiceConfig('identity', { NODE_ENV: 'test', LOG_LEVEL: 'silent', IDENTITY_DATABASE_URL: url }),
    );
    app.get('/items/:id', async () => ({ ok: true }));
    app.get('/falla', async () => {
      throw new Error('falla');
    });
    await app.inject('/items/abc-123?token=secreto');
    await app.inject('/falla');
    const { body } = await app.inject('/metrics');
    expect(body).toMatch(/http_requests_total\{[^}]*route="\/items\/:id"[^}]*\} 1/);
    expect(body).toMatch(/http_request_errors_total\{[^}]*route="\/falla"[^}]*\} 1/);
    expect(body).toContain('http_request_duration_seconds_bucket');
    expect(body).toContain('service="identity"');
    expect(body).not.toMatch(/abc-123|secreto/);
  });
});

describe('outbox', () => {
  const recorder = () => {
    const rows: Record<string, unknown>[] = [];
    const tx: OutboxTransaction = { outboxEvent: { create: async ({ data }) => void rows.push(data) } };
    return { rows, tx };
  };

  it('usa el mismo identificador en el sobre y en el registro de auditoría', async () => {
    const { rows, tx } = recorder();
    const eventId = await appendAuditEvent(tx, {
      source: 'identity',
      action: 'LOGIN_OK',
      resourceType: 'session',
      result: 'EXITO',
      correlationId: 'correlation-1',
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: eventId, payload: { eventId } });
  });

  it('rechaza un payload fuera de contrato antes de escribirlo', async () => {
    const { rows, tx } = recorder();
    const invalid = appendEvent(tx, {
      type: 'commercial.article.reviewed',
      source: 'commercial',
      aggregateId: randomUUID(),
      correlationId: 'correlation-1',
      payload: { userId: 'u', articleId: 'a', status: 'INVENTADO' as 'APROBADO' },
    });
    await expect(invalid).rejects.toThrow();
    expect(rows).toHaveLength(0);
  });

  it('aumenta la espera entre intentos hasta un máximo', () => {
    expect([1, 2, 3, 4].map(backoffMs)).toEqual([1_000, 2_000, 4_000, 8_000]);
    expect(backoffMs(50)).toBe(60_000);
  });
});
