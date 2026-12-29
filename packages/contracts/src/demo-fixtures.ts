import type { Role, UserStatus } from './common.js';

/**
 * Referencias comunes para los seeds de cada servicio. No contienen PII ni credenciales:
 * Identity crea las cuentas con estos IDs y los demás servicios solo los referencian.
 */
export interface DemoUser {
  key: string;
  id: string;
  roles: Role[];
  status: UserStatus;
}

const demoUserId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const DEMO_USERS = [
  { key: 'admin', id: demoUserId(1), roles: ['ADMIN_SUBASTAS'], status: 'ACTIVA' },
  { key: 'auditor', id: demoUserId(2), roles: ['AUDITOR'], status: 'ACTIVA' },
  { key: 'verificador', id: demoUserId(3), roles: ['VERIFICADOR'], status: 'ACTIVA' },
  { key: 'verificador2', id: demoUserId(4), roles: ['VERIFICADOR'], status: 'ACTIVA' },
  { key: 'vendedor', id: demoUserId(5), roles: ['VENDEDOR'], status: 'ACTIVA' },
  { key: 'comprador1', id: demoUserId(6), roles: ['COMPRADOR'], status: 'ACTIVA' },
  { key: 'comprador2', id: demoUserId(7), roles: ['COMPRADOR'], status: 'ACTIVA' },
  { key: 'comerciante', id: demoUserId(8), roles: ['COMPRADOR', 'VENDEDOR'], status: 'ACTIVA' },
  { key: 'pendiente', id: demoUserId(9), roles: ['COMPRADOR', 'VENDEDOR'], status: 'PENDIENTE' },
] as const satisfies readonly DemoUser[];

export type DemoUserKey = (typeof DEMO_USERS)[number]['key'];

export function demoUser(key: DemoUserKey): DemoUser {
  const user = DEMO_USERS.find((candidate) => candidate.key === key);
  if (!user) throw new Error(`Usuario de demostración desconocido: ${key}`);
  return user;
}

/** CUID que ya usaban los artículos y subastas ficticios del 1B; se conservan como cadenas opacas. */
export const demoCommercialId = (n: number) => `cseed2026${String(n).padStart(16, '0')}`;
