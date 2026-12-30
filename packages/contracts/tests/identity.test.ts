import { describe, expect, it } from 'vitest';
import {
  identityAccountRolesSchema,
  identityAuthorizationSchema,
  identityAuthorizeSchema,
  identityRegistrationRolesSchema,
  identityRolesSchema,
  roleSchema,
} from '../src/index.js';

describe('combinaciones de roles de Identity', () => {
  it('acepta roles individuales y solo permite que comprador y vendedor coexistan', () => {
    for (const first of roleSchema.options) {
      expect(identityRolesSchema.safeParse([first]).success).toBe(true);
      for (const second of roleSchema.options) {
        const allowed = first === 'COMPRADOR' && second === 'VENDEDOR' ||
          first === 'VENDEDOR' && second === 'COMPRADOR';
        expect(identityRolesSchema.safeParse([first, second]).success).toBe(allowed);
      }
    }
    expect(identityRolesSchema.safeParse(['COMPRADOR', 'VENDEDOR', 'VERIFICADOR']).success).toBe(false);
  });

  it('aplica la misma restricción en la asignación y en la respuesta de revalidación', () => {
    const valid = ['COMPRADOR', 'VENDEDOR'];
    const invalid = ['ADMIN_SUBASTAS', 'COMPRADOR'];
    for (const [roles, allowed] of [[valid, true], [invalid, false]] as const) {
      expect(identityAccountRolesSchema.safeParse({ roles, reason: 'CAMBIO_AUTORIZADO' }).success).toBe(allowed);
      expect(identityAuthorizationSchema.safeParse({ active: true, roles, authVersion: 4 }).success).toBe(allowed);
    }
    expect(identityAccountRolesSchema.safeParse({ roles: [], reason: 'CAMBIO_AUTORIZADO' }).success).toBe(false);
    expect(identityRegistrationRolesSchema.safeParse(valid).success).toBe(true);
    expect(identityRegistrationRolesSchema.safeParse(['VERIFICADOR']).success).toBe(false);
  });

  it('distingue los roles admitidos por una ruta de los roles de una cuenta', () => {
    const input = { userId: 'user-1', sid: 'session-1', authVersion: 4 };
    expect(identityAuthorizeSchema.safeParse({ ...input, requiredRoles: ['ADMIN_SUBASTAS', 'VERIFICADOR'] }).success).toBe(true);
    expect(identityAuthorizeSchema.safeParse({ ...input, requiredRoles: ['AUDITOR', 'AUDITOR'] }).success).toBe(false);
  });
});
