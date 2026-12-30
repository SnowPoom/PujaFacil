import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServiceApp, loadServiceConfig, success } from '../src/index.js';
import {
  API_AUDIENCE, IDENTITY_ISSUER, identityJwks, optionalActor, registerSecurity, requireActor,
  requireSameOrigin, serviceClient, verifyAccessToken,
} from '../src/security/index.js';

const config = loadServiceConfig('identity', {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  IDENTITY_DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused',
});
const signingKey = await generateKeyPair('RS256');
const jwtKey = createLocalJWKSet({ keys: [{ ...await exportJWK(signingKey.publicKey), kid: 'key-1', alg: 'RS256' }] });
const authorize = vi.fn(async () => ({
  active: true, roles: ['VENDEDOR'] as ['VENDEDOR'], authVersion: 4, status: 'ACTIVA' as const,
}));

function sign(overrides: JWTPayload = {}, key = signingKey.privateKey, kid = 'key-1'): Promise<string> {
  const iat = Math.floor(Date.now() / 1000);
  return new SignJWT({
    sub: 'legacy-user-id', sid: 'session-1', authVersion: 4, roles: ['VENDEDOR'], amr: ['pwd'],
    iss: IDENTITY_ISSUER, aud: API_AUDIENCE, iat, exp: iat + 300, ...overrides,
  }).setProtectedHeader({ alg: 'RS256', kid }).sign(key);
}

describe('autorización compartida', () => {
  let app: FastifyInstance;
  beforeAll(() => {
    app = createServiceApp(config);
    registerSecurity(app, { jwtKey, authorize });
    app.get('/api/public', async (request) => success(await optionalActor(request)));
    app.get('/api/private', async (request) => success(await requireActor(request, { roles: ['VENDEDOR'] })));
    app.get('/api/profile', async (request) => success(await requireActor(request, { active: false })));
    app.get('/api/privileged', async (request) => success(await requireActor(request, { privileged: true })));
    app.post('/api/origin', async (request) => {
      requireSameOrigin(request);
      return success(true);
    });
  });
  afterAll(() => app.close());

  const get = (url: string, token?: string) =>
    app.inject({ url, headers: token === undefined ? {} : { authorization: `Bearer ${token}` } });

  it('admite un visitante sin token y rechaza un token inválido incluso en ruta pública', async () => {
    expect((await get('/api/public')).json()).toEqual(success(null));
    expect((await get('/api/public', 'invalid')).statusCode).toBe(401);
    expect((await get('/api/private')).statusCode).toBe(401);
  });

  it('comprueba firma, exp, issuer, audiencia y versión', async () => {
    const otherKey = await generateKeyPair('RS256');
    const now = Math.floor(Date.now() / 1000);
    const tokens = await Promise.all([
      sign({}, otherKey.privateKey), sign({ iat: now - 70, exp: now - 5 }),
      sign({ iss: 'other' }), sign({ aud: 'other' }), sign({ authVersion: 3 }),
      sign({ sid: '' }), sign({ iat: now, exp: now + 301 }),
    ]);
    for (const token of tokens) expect((await get('/api/private', token)).statusCode).toBe(401);
  });

  it('revalida sesión en Identity y conserva roles únicamente cuando coinciden', async () => {
    const token = await sign();
    expect((await get('/api/private', token)).json().data).toMatchObject({ userId: 'legacy-user-id', roles: ['VENDEDOR'] });
    expect(authorize).toHaveBeenCalledWith({ userId: 'legacy-user-id', authVersion: 4, sid: 'session-1' }, expect.any(String));
    const buyer = await sign({ roles: ['COMPRADOR'] });
    expect((await get('/api/private', buyer)).statusCode).toBe(403);
    expect((await get('/api/privileged', token)).statusCode).toBe(403);
    expect((await get('/api/privileged', await sign({ amr: ['mfa'] }))).statusCode).toBe(403);
    expect((await get('/api/privileged', await sign({ amr: ['pwd', 'mfa'] }))).statusCode).toBe(200);
  });

  it('rechaza un JWT firmado con roles incompatibles antes de consultar la sesión', async () => {
    authorize.mockClear();
    const token = await sign({ roles: ['VENDEDOR', 'ADMIN_SUBASTAS'], amr: ['pwd', 'mfa'] });
    expect((await get('/api/public', token)).statusCode).toBe(401);
    expect(authorize).not.toHaveBeenCalled();
  });

  it('exige roles compatibles en la revalidación y permite una cuenta comprador-vendedor', async () => {
    const token = await sign({ roles: ['COMPRADOR', 'VENDEDOR'] });
    const check = vi.fn().mockResolvedValue({ active: true, status: 'ACTIVA', authVersion: 4, roles: ['COMPRADOR', 'VENDEDOR'] });
    const sessionApp = createServiceApp(config);
    registerSecurity(sessionApp, { jwtKey, authorize: check });
    sessionApp.get('/api/private', async (request) => success(await requireActor(request, { roles: ['VENDEDOR'] })));
    try {
      const headers = { authorization: `Bearer ${token}` };
      const accepted = await sessionApp.inject({ url: '/api/private', headers });
      expect(accepted.statusCode).toBe(200);
      expect(accepted.json().data.roles).toEqual(['COMPRADOR', 'VENDEDOR']);
      check.mockResolvedValueOnce({ active: true, status: 'ACTIVA', authVersion: 4, roles: ['VENDEDOR', 'ADMIN_SUBASTAS'] });
      expect((await sessionApp.inject({ url: '/api/private', headers })).statusCode).toBe(503);
      check.mockResolvedValueOnce({ active: true, status: 'ACTIVA', authVersion: 4, roles: [] });
      expect((await sessionApp.inject({ url: '/api/private', headers })).statusCode).toBe(403);
      check.mockResolvedValueOnce(null);
      expect((await sessionApp.inject({ url: '/api/private', headers })).statusCode).toBe(401);
    } finally {
      await sessionApp.close();
    }
  });

  it('limita sesiones pendientes y deniega cuando no puede revalidar el sid', async () => {
    const token = await sign();
    const pending = { active: false, roles: ['VENDEDOR' as const] as ['VENDEDOR'], authVersion: 4, status: 'PENDIENTE' as const };
    const pendingApp = createServiceApp(config);
    const check = vi.fn().mockResolvedValue(pending);
    registerSecurity(pendingApp, { jwtKey, authorize: check });
    pendingApp.get('/api/profile', async (request) => success(await requireActor(request, { active: false })));
    pendingApp.get('/api/private', async (request) => success(await requireActor(request)));
    try {
      const headers = { authorization: `Bearer ${token}` };
      expect((await pendingApp.inject({ url: '/api/profile', headers })).statusCode).toBe(200);
      expect((await pendingApp.inject({ url: '/api/private', headers })).statusCode).toBe(403);
      check.mockResolvedValueOnce(null);
      expect((await pendingApp.inject({ url: '/api/profile', headers })).statusCode).toBe(401);
      check.mockRejectedValueOnce(new Error('timeout'));
      expect((await pendingApp.inject({ url: '/api/private', headers })).statusCode).toBe(503);
    } finally {
      await pendingApp.close();
    }
  });

  it('exige el origen completo de la aplicación', async () => {
    for (const origin of ['https://localhost', 'https://localhost.ejemplo.test', 'null', undefined]) {
      const result = await app.inject({ method: 'POST', url: '/api/origin', headers: origin ? { origin } : {} });
      expect(result.statusCode).toBe(origin === 'https://localhost' ? 200 : 403);
    }
  });

  it('recarga claves desconocidas tras el intervalo de protección de JWKS', async () => {
    const next = await generateKeyPair('RS256');
    const request = vi.fn()
      .mockResolvedValueOnce({ keys: [{ ...await exportJWK(signingKey.publicKey), kid: 'key-1' }] })
      .mockResolvedValueOnce({ keys: [{ ...await exportJWK(next.publicKey), kid: 'key-2' }] });
    const jwks = identityJwks({ url: new URL('https://identity:4101/'), request });
    await verifyAccessToken(await sign(), jwks);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 2100);
      await expect(verifyAccessToken(await sign({}, next.privateKey, 'key-2'), jwks)).resolves.toMatchObject({ sid: 'session-1' });
    } finally {
      vi.useRealTimers();
    }
    expect(request.mock.calls).toEqual([['/internal/jwks'], ['/internal/jwks']]);
  });

  it('impide llamar a servicios ajenos y usar una URL interna de producción sin TLS', async () => {
    expect(() => serviceClient('identity', { service: 'commercial', env: 'production', tlsDirectory: null })).toThrow();
    const client = serviceClient('identity', { service: 'audit', env: 'test', tlsDirectory: null });
    await expect(client.request('/internal/authorize')).rejects.toMatchObject({ statusCode: 403 });
    const commercial = serviceClient('identity', { service: 'commercial', env: 'test', tlsDirectory: null });
    await expect(commercial.request('/internal/../api/private')).rejects.toMatchObject({ statusCode: 403 });
  });
});
