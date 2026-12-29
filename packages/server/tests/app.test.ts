import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createServiceApp, HttpError, loadServiceConfig, registerPending, safeError } from '../src/index.js';

const env = { NODE_ENV: 'test', LOG_LEVEL: 'silent', IDENTITY_DATABASE_URL: 'postgresql://u:p@localhost:1/x' };
const config = (extra: Record<string, string> = {}) => loadServiceConfig('identity', { ...env, ...extra });

let app = createServiceApp(config());
afterEach(() => app.close());

describe('configuración', () => {
  it('nombra la variable incorrecta sin mostrar su valor', () => {
    expect(() => config({ IDENTITY_DATABASE_URL: 'mysql://secreto' })).toThrow(/IDENTITY_DATABASE_URL/);
    expect(() => config({ IDENTITY_DATABASE_URL: 'mysql://secreto' })).not.toThrow(/secreto/);
  });

  it('no toma la base de datos de otro servicio', () => {
    expect(() => loadServiceConfig('commercial', env)).toThrow(/COMMERCIAL_DATABASE_URL/);
  });
});

describe('aplicación base', () => {
  it('distingue proceso activo de dependencias disponibles', async () => {
    app = createServiceApp(config());
    app.pf.addReadinessCheck('database', async () => {
      throw new Error('caída');
    });
    expect((await app.inject('/health')).statusCode).toBe(200);
    const ready = await app.inject('/ready');
    expect(ready.statusCode).toBe(503);
    expect(ready.json().error.message).toContain('database');
  });

  it('propaga un X-Request-Id válido y reemplaza uno peligroso', async () => {
    app = createServiceApp(config());
    const kept = await app.inject({ url: '/health', headers: { 'x-request-id': 'abc-12345' } });
    expect(kept.headers['x-request-id']).toBe('abc-12345');
    const replaced = await app.inject({ url: '/health', headers: { 'x-request-id': 'a b"<script>' } });
    expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('responde los errores con el formato del contrato y sin detalles internos', async () => {
    app = createServiceApp(config());
    app.get('/boom', async () => {
      throw new Error('SELECT cedula FROM users');
    });
    app.get('/conflict', async () => {
      throw new HttpError(409, 'VERSION_CONFLICT', 'El artículo cambió.');
    });
    app.get('/invalid', async () => z.object({ title: z.string() }).parse({}));
    const boom = await app.inject('/boom');
    expect(boom.statusCode).toBe(500);
    expect(boom.body).not.toContain('cedula');
    expect((await app.inject('/conflict')).json()).toEqual({
      ok: false,
      error: { code: 'VERSION_CONFLICT', message: 'El artículo cambió.' },
    });
    const invalid = await app.inject('/invalid');
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.message).toContain('title');
    expect((await app.inject('/nada')).json().error.code).toBe('NOT_FOUND');
  });

  it('omite el mensaje original en los datos para logs', () => {
    expect(JSON.stringify(safeError(new Error('correo@persona.test')))).not.toContain('correo@persona.test');
  });
});

describe('stubs', () => {
  const info = { owner: 'Christian', milestone: 'C1' };

  it('responde 501 fuera de producción', async () => {
    app = createServiceApp(config());
    registerPending(app, info, ['POST /api/identity/auth/register']);
    const response = await app.inject({ method: 'POST', url: '/api/identity/auth/register' });
    expect(response.statusCode).toBe(501);
    expect(response.json().error.code).toBe('NOT_IMPLEMENTED');
  });

  it('impide arrancar en producción salvo habilitación explícita', () => {
    app = createServiceApp(config({ NODE_ENV: 'production' }));
    expect(() => registerPending(app, info, ['GET /x'])).toThrow(/pendientes/);
    const allowed = createServiceApp(config({ NODE_ENV: 'production', ALLOW_PENDING_ROUTES: 'true' }));
    expect(() => registerPending(allowed, info, ['GET /x'])).not.toThrow();
  });
});
