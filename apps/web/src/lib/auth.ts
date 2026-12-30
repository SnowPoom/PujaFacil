import type { IdentityAccess, IdentityLogin, IdentityMfaChallenge, UserSelf } from '@pf/contracts';
import { readonly, writable } from 'svelte/store';

export type SessionUser = Pick<UserSelf, 'id' | 'roles' | 'status' | 'nombreCompleto'>;
export type LoginInput = IdentityLogin;

export type Session =
  | { state: 'loading'; user: null }
  | { state: 'anonymous'; user: null }
  | { state: 'authenticated'; user: SessionUser };

const store = writable<Session>({ state: 'loading', user: null });
export const session = readonly(store);
let token: string | null = null;
let mutations: Promise<unknown> = Promise.resolve();
let refreshing: Promise<boolean> | undefined;

// The cookie can rotate on these responses. Apply the requests and state changes in the same order.
function serialize<T>(change: () => Promise<T>): Promise<T> {
  const operation = mutations.then(change);
  mutations = operation.catch(() => undefined);
  return operation;
}

async function post(endpoint: 'login' | 'refresh' | 'logout', body?: IdentityLogin): Promise<unknown> {
  const response = await fetch(`/api/identity/auth/${endpoint}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Identity respondió con HTTP ${response.status}.`);
  const payload: unknown = await response.json();
  if (typeof payload !== 'object' || !payload || !('ok' in payload) || payload.ok !== true || !('data' in payload)) {
    throw new Error('La respuesta de Identity no es válida.');
  }
  return payload.data;
}

function setAccess(access: IdentityAccess | null): void {
  token = access?.accessToken ?? null;
  if (!access) {
    store.set({ state: 'anonymous', user: null });
    return;
  }
  const { id, roles, status, nombreCompleto } = access.user;
  store.set({ state: 'authenticated', user: { id, roles, status, nombreCompleto } });
}

export async function bootstrap(): Promise<void> {
  await refresh();
}

export function login(input: LoginInput): Promise<IdentityMfaChallenge | undefined> {
  return serialize(async () => {
    const data = await post('login', input);
    const { identityLoginResultSchema } = await import('@pf/contracts/identity');
    const result = identityLoginResultSchema.parse(data);
    if ('mfaRequired' in result) return result;
    setAccess(result);
    return undefined;
  });
}

export function logout(): Promise<void> {
  return serialize(async () => {
    try {
      const data = await post('logout');
      const { identityLogoutSchema } = await import('@pf/contracts/identity');
      identityLogoutSchema.parse(data);
    } finally {
      setAccess(null);
    }
  });
}

export function refresh(): Promise<boolean> {
  return refreshing ??= serialize(async () => {
    try {
      const data = await post('refresh');
      // Visitors without a session do not need the Identity validators in the initial bundle.
      const { identityAccessSchema } = await import('@pf/contracts/identity');
      setAccess(identityAccessSchema.parse(data));
      return true;
    } catch {
      setAccess(null);
      return false;
    }
  }).finally(() => { refreshing = undefined; });
}

export function accessToken(): string | null {
  return token;
}
