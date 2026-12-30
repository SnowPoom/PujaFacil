import { get } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';

const user = {
  id: 'demo-user',
  nombreCompleto: 'Cuenta ficticia',
  roles: ['COMPRADOR'],
  status: 'ACTIVA',
  email: 'demo@pujafacil.test',
};
const success = (data: unknown) => Response.json({ ok: true, data });
const setup = async () => {
  vi.resetModules();
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  return { auth: await import('../src/lib/auth'), fetch };
};
afterEach(() => vi.unstubAllGlobals());

describe('sesión SPA de Identity', () => {
  it('exige una respuesta real de Identity para salir del estado anónimo', async () => {
    const { auth, fetch } = await setup();
    fetch.mockResolvedValueOnce(new Response(null, { status: 501 }));
    await auth.bootstrap();
    expect(get(auth.session)).toEqual({ state: 'anonymous', user: null });
    expect(auth.accessToken()).toBeNull();
    expect(fetch).toHaveBeenCalledWith('/api/identity/auth/refresh', expect.objectContaining({ credentials: 'same-origin' }));
  });

  it('separa el desafío MFA de una sesión y rechaza una respuesta que mezcla ambos', async () => {
    const { auth, fetch } = await setup();
    const challenge = { mfaRequired: true, challengeId: 'mfa-1' };
    const input = { email: user.email, password: 'entrada-ficticia' };
    fetch.mockResolvedValueOnce(success(challenge));
    await expect(auth.login(input)).resolves.toEqual(challenge);
    expect(auth.accessToken()).toBeNull();
    fetch.mockResolvedValueOnce(success({ ...challenge, accessToken: 'inadmisible' }));
    await expect(auth.login(input)).rejects.toThrow();
    expect(auth.accessToken()).toBeNull();
  });

  it('agrupa renovaciones concurrentes y limpia la sesión al cerrar', async () => {
    const { auth, fetch } = await setup();
    fetch.mockResolvedValueOnce(success({ accessToken: 'token-ficticio', user }));
    expect(await Promise.all([auth.refresh(), auth.refresh()])).toEqual([true, true]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(auth.accessToken()).toBe('token-ficticio');
    expect(get(auth.session)).toEqual({
      state: 'authenticated',
      user: { id: user.id, roles: user.roles, status: user.status, nombreCompleto: user.nombreCompleto },
    });
    fetch.mockResolvedValueOnce(success({ loggedOut: true }));
    await auth.logout();
    expect(get(auth.session)).toEqual({ state: 'anonymous', user: null });
    expect(auth.accessToken()).toBeNull();
  });
});
