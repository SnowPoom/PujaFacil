import type { Actor } from '@pf/contracts';
import { describe, expect, it, vi } from 'vitest';
import { assertEditableArticle, authorizeCommercial, recordCommercialAudit } from '../src/modules/security/policy.js';

const seller: Actor = { userId: 'seller-1', sid: 'sid-1', status: 'ACTIVA', authVersion: 1, roles: ['VENDEDOR'], amr: ['pwd'] };
const admin: Actor = { ...seller, userId: 'admin-1', roles: ['ADMIN_SUBASTAS'], amr: ['pwd', 'mfa'] };
const draft = { ownerId: seller.userId, status: 'BORRADOR' };

describe('políticas comerciales', () => {
  it('deniega por defecto y admite lectura pública solo en estados publicados', () => {
    expect(() => authorizeCommercial(null, 'ARTICLE_READ', draft)).toThrow();
    expect(() => authorizeCommercial(null, 'ARTICLE_READ', { status: 'APROBADO' })).not.toThrow();
    expect(() => authorizeCommercial(null, 'FILE_READ', { status: 'APROBADO', fileKind: 'CERTIFICADO', fileStatus: 'APROBADO' })).toThrow();
    expect(() => authorizeCommercial(null, 'FILE_READ', { status: 'APROBADO', fileKind: 'FOTO', fileStatus: 'DISPONIBLE' })).not.toThrow();
  });

  it('exige el estado, rol y propietario correctos para editar o eliminar', () => {
    expect(() => authorizeCommercial(seller, 'ARTICLE_WRITE', draft)).not.toThrow();
    expect(() => authorizeCommercial(seller, 'ARTICLE_WRITE', { ...draft, ownerId: 'somebody-else' })).toThrow();
    expect(() => authorizeCommercial({ ...seller, roles: ['COMPRADOR'] }, 'ARTICLE_WRITE', draft)).toThrow();
    expect(() => authorizeCommercial({ ...seller, status: 'PENDIENTE' }, 'ARTICLE_WRITE', draft)).toThrow();
    expect(() => authorizeCommercial(seller, 'ARTICLE_DELETE', { ...draft, status: 'REQUIERE_CORRECCIONES' })).toThrow();
    expect(() => assertEditableArticle({ status: 'BORRADOR', version: 2 }, 1)).toThrow();
  });

  it('restringe decisiones al verificador asignado y gestión al administrador con MFA', () => {
    const verifier: Actor = { ...seller, userId: 'verifier', roles: ['VERIFICADOR'] };
    const review = { verifierId: 'somebody-else', status: 'PENDIENTE' };
    expect(() => authorizeCommercial(verifier, 'REVIEW_DECIDE', review)).toThrow();
    expect(() => authorizeCommercial(verifier, 'REVIEW_DECIDE', { ...review, verifierId: verifier.userId })).not.toThrow();
    expect(() => authorizeCommercial(admin, 'AUCTION_MANAGE', {})).not.toThrow();
    expect(() => authorizeCommercial({ ...admin, amr: ['pwd'] }, 'AUCTION_MANAGE', {})).toThrow();
    expect(() => authorizeCommercial({ ...admin, roles: ['ADMIN_SUBASTAS', 'AUDITOR'] }, 'REPORT_READ', {})).toThrow();
    expect(() => authorizeCommercial({ ...seller, roles: ['COMPRADOR'] }, 'ORDER_READ', { buyerId: 'somebody-else' })).toThrow();
    expect(() => authorizeCommercial(seller, 'ORDER_READ', { sellerId: seller.userId })).toThrow();
    expect(() => authorizeCommercial(seller, 'DELIVERY_READ', { sellerId: seller.userId })).not.toThrow();
  });

  it('registra auditoría en el outbox de la transacción y propaga el fallo de persistencia', async () => {
    const create = vi.fn().mockResolvedValue(null);
    const tx = { outboxEvent: { create } };
    const resource = { type: 'ARTICLE' as const, id: 'article-1', correlationId: 'request-1' };
    await recordCommercialAudit(tx, seller, 'ARTICLE_SUBMITTED', resource, 'EXITO');
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({
      type: 'security.audit.recorded',
      payload: expect.objectContaining({ actorId: seller.userId, resourceId: 'article-1' }),
    }) });
    create.mockRejectedValueOnce(new Error('Outbox no disponible'));
    await expect(recordCommercialAudit(tx, seller, 'ARTICLE_SUBMITTED', resource, 'EXITO')).rejects.toThrow();
  });
});
