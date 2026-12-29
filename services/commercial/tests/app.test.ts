import { loadOpenApi, loadServiceConfig, openApiMismatches } from '@pf/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp, openApiFile } from '../src/app.js';
import { createDatabase } from '../src/infrastructure/prisma.js';

/** Puerto cerrado a propósito: estas pruebas no necesitan BD y comprueban que /ready lo detecta. */
const env = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  COMMERCIAL_DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused?connect_timeout=1',
};
const build = () => {
  const config = loadServiceConfig('commercial', env);
  return buildApp({ config, database: createDatabase(config.databaseUrl), broker: null });
};

describe('servicio commercial', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await build();
  });
  afterAll(() => app.close());

  it('está activo aunque la base de datos no responda, pero no listo', async () => {
    const health = await app.inject('/health');
    expect(health.json()).toEqual({ ok: true, data: { status: 'up', service: 'commercial' } });
    const ready = await app.inject('/ready');
    expect(ready.statusCode).toBe(503);
    expect(ready.json().error.message).toContain('database');
  });

  it('mantiene OpenAPI en sincronía con las rutas registradas', async () => {
    expect(openApiMismatches(app, await loadOpenApi(openApiFile))).toEqual([]);
  });

  it('publica Swagger UI bajo el prefijo del servicio', async () => {
    expect((await app.inject('/api/commercial/docs/json')).json().info.title).toContain('Commercial');
  });

  // Eliminar cuando el servicio ya no tenga rutas pendientes.
  it('responde 501 en las rutas pendientes y no las admite en producción', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/commercial/articles' });
    expect(response.statusCode).toBe(501);
    const config = { ...loadServiceConfig('commercial', env), allowPendingRoutes: false };
    const database = createDatabase(config.databaseUrl);
    await expect(buildApp({ config, database, broker: null })).rejects.toThrow(/pendientes/);
  });
});
