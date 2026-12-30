import { loadOpenApi, loadServiceConfig, openApiMismatches } from '@pf/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp, openApiFile } from '../src/app.js';
import { createDatabase } from '../src/infrastructure/prisma.js';

/** Puerto cerrado a propósito: estas pruebas no necesitan BD y comprueban que /ready lo detecta. */
const env = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  IDENTITY_DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused?connect_timeout=1',
};
const build = () => {
  const config = loadServiceConfig('identity', env);
  return buildApp({ config, database: createDatabase(config.databaseUrl), broker: null });
};

describe('servicio identity', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await build();
  });
  afterAll(() => app.close());

  it('está activo aunque la base de datos no responda, pero no listo', async () => {
    const health = await app.inject('/health');
    expect(health.json()).toEqual({ ok: true, data: { status: 'up', service: 'identity' } });
    const ready = await app.inject('/ready');
    expect(ready.statusCode).toBe(503);
    expect(ready.json().error.message).toContain('database');
  });

  it('mantiene OpenAPI en sincronía con las rutas registradas', async () => {
    expect(openApiMismatches(app, await loadOpenApi(openApiFile))).toEqual([]);
  });

  it('publica Swagger UI bajo el prefijo del servicio', async () => {
    expect((await app.inject('/api/identity/docs/json')).json().info.title).toContain('Identity');
  });

  it('publica las mismas restricciones de roles y separa el desafío MFA del acceso', async () => {
    const { components } = await loadOpenApi(openApiFile);
    const schemas = components?.schemas;
    const roles = { $ref: '#/components/schemas/IdentityRoles' };
    expect(schemas?.IdentityRoles).toEqual({
      oneOf: [
        { type: 'array', maxItems: 2, uniqueItems: true, items: { type: 'string', enum: ['COMPRADOR', 'VENDEDOR'] } },
        { type: 'array', minItems: 1, maxItems: 1, items: { type: 'string', enum: ['VERIFICADOR', 'ADMIN_SUBASTAS', 'AUDITOR'] } },
      ],
    });
    expect(schemas?.UserSelf).toMatchObject({ properties: { roles } });
    expect(schemas?.UserSummary).toMatchObject({ properties: { roles } });
    expect(schemas?.AccountRoles).toMatchObject({ properties: { roles: { allOf: [roles, { type: 'array', minItems: 1 }] } } });
    expect(schemas?.ProfilePatch).toMatchObject({ minProperties: 1 });
    expect(schemas?.LoginResult).toEqual({
      oneOf: [{ $ref: '#/components/schemas/Access' }, { $ref: '#/components/schemas/MfaChallenge' }],
    });
    expect(schemas?.MfaChallenge).toMatchObject({ required: ['mfaRequired', 'challengeId'], additionalProperties: false });
    expect(schemas?.MfaChallenge).not.toHaveProperty('properties.accessToken');
  });

  // Eliminar cuando el servicio ya no tenga rutas pendientes.
  it('responde 501 en las rutas pendientes y no las admite en producción', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/identity/auth/register' });
    expect(response.statusCode).toBe(501);
    const config = { ...loadServiceConfig('identity', env), allowPendingRoutes: false };
    const database = createDatabase(config.databaseUrl);
    await expect(buildApp({ config, database, broker: null })).rejects.toThrow(/pendientes/);
  });
});
