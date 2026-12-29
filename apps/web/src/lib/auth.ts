import type { Role, UserStatus } from '@pf/contracts';
import { readonly, writable } from 'svelte/store';

/**
 * Sesión de la SPA. Propietario: Christian (C6). Este archivo fija solo la interfaz pactada:
 * no simula un acceso, por lo que la sesión permanece anónima hasta su implementación.
 */
export interface SessionUser {
  id: string;
  roles: Role[];
  status: UserStatus;
  nombreCompleto: string;
}

export type Session =
  | { state: 'loading'; user: null }
  | { state: 'anonymous'; user: null }
  | { state: 'authenticated'; user: SessionUser };

export interface LoginInput {
  email: string;
  password: string;
  mfaCode?: string;
}

const store = writable<Session>({ state: 'loading', user: null });
export const session = readonly(store);

const pending = (): Error => new Error('Autenticación pendiente (Christian, C6)');

/** Recupera la sesión al abrir la SPA. */
export async function bootstrap(): Promise<void> {
  store.set({ state: 'anonymous', user: null });
}

export async function login(_input: LoginInput): Promise<void> {
  throw pending();
}

export async function logout(): Promise<void> {
  throw pending();
}

/** Renueva el access token con la cookie; devuelve false si ya no hay sesión. */
export async function refresh(): Promise<boolean> {
  return false;
}

/** Access token en memoria. Nunca se persiste en localStorage ni en la URL. */
export function accessToken(): string | null {
  return null;
}
