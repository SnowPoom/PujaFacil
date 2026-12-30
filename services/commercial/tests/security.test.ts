import type { Actor } from '@pf/contracts';
import { describe, expect, it } from 'vitest';
import { assertEditableArticle, authorizeCommercial, type CommercialAction } from '../src/modules/security/policy.js';

const seller: Actor = { userId: 'seller-1', sid: 'sid-1', status: 'ACTIVA', authVersion: 1, roles: ['VENDEDOR'], amr: ['pwd'] };
const admin: Actor = { ...seller, userId: 'admin-1', roles: ['ADMIN_SUBASTAS'], amr: ['pwd', 'mfa'] };
const draft = { ownerId: seller.userId, status: 'BORRADOR' };

describe('políticas comerciales', () => {
  it('distingue el catálogo público del expediente privado incluso si el artículo está publicado', () => {
    const publicScope = { scope: 'public' as const };
    const approved = { ...draft, status: 'APROBADO' };
    const otherSeller = { ...seller, userId: 'other-seller' };
    expect(() => authorizeCommercial(null, 'ARTICLE_READ', draft)).toThrow();
    expect(() => authorizeCommercial(null, 'ARTICLE_READ', { ...approved, ...publicScope })).not.toThrow();
    expect(() => authorizeCommercial(null, 'ARTICLE_READ', approved)).toThrow();
    expect(() => authorizeCommercial(otherSeller, 'ARTICLE_READ', approved)).toThrow();
    expect(() => authorizeCommercial(seller, 'ARTICLE_READ', approved)).not.toThrow();
    expect(() => authorizeCommercial(seller, 'ARTICLE_READ', { ...draft, ...publicScope })).toThrow();
  });

  it('publica solo fotos aprobadas y permite los adjuntos disponibles al revisor asignado', () => {
    const photo = { ...draft, status: 'APROBADO', fileKind: 'FOTO' as const };
    const certificate = { ...photo, fileKind: 'CERTIFICADO' as const, fileStatus: 'APROBADO' as const };
    const verifier: Actor = { ...seller, userId: 'verifier', roles: ['VERIFICADOR'] };
    const inReview = { ...certificate, status: 'PENDIENTE_REVISION', fileStatus: 'DISPONIBLE' as const, verifierId: verifier.userId };
    expect(() => authorizeCommercial(null, 'FILE_READ', { ...photo, fileStatus: 'APROBADO' })).not.toThrow();
    expect(() => authorizeCommercial(null, 'FILE_READ', { ...photo, fileStatus: 'DISPONIBLE' })).toThrow();
    expect(() => authorizeCommercial(null, 'FILE_READ', { ...photo, status: 'ARCHIVADO', fileStatus: 'APROBADO' })).toThrow();
    expect(() => authorizeCommercial(null, 'FILE_READ', certificate)).toThrow();
    expect(() => authorizeCommercial(verifier, 'FILE_READ', inReview)).not.toThrow();
    expect(() => authorizeCommercial(verifier, 'FILE_READ', { ...inReview, verifierId: 'other-verifier' })).toThrow();
    expect(() => authorizeCommercial(verifier, 'FILE_READ', { ...inReview, fileStatus: 'CUARENTENA' })).toThrow();
  });

  it('permite al vendedor el historial propio y reserva el expediente al personal autorizado', () => {
    const historyScope = { scope: 'history' as const };
    const review = { ...draft, verifierId: 'verifier', status: 'PENDIENTE' };
    expect(() => authorizeCommercial(seller, 'REVIEW_READ', { ...review, ...historyScope })).not.toThrow();
    expect(() => authorizeCommercial(seller, 'REVIEW_READ', { ...review, ...historyScope, ownerId: 'other' })).toThrow();
    expect(() => authorizeCommercial(seller, 'REVIEW_READ', review)).toThrow();
    expect(() => authorizeCommercial(seller, 'REVIEW_DECIDE', { ...review, ...historyScope })).toThrow();
  });

  it('exige el estado, rol y propietario correctos para editar o eliminar', () => {
    expect(() => authorizeCommercial(seller, 'ARTICLE_WRITE', draft)).not.toThrow();
    expect(() => authorizeCommercial(seller, 'ARTICLE_WRITE', { ...draft, ownerId: 'somebody-else' })).toThrow();
    expect(() => authorizeCommercial({ ...seller, roles: ['COMPRADOR'] }, 'ARTICLE_WRITE', draft)).toThrow();
    expect(() => authorizeCommercial({ ...seller, status: 'PENDIENTE' }, 'ARTICLE_WRITE', draft)).toThrow();
    expect(() => authorizeCommercial(seller, 'ARTICLE_SUBMIT', { ...draft, status: 'REQUIERE_CORRECCIONES' })).not.toThrow();
    expect(() => authorizeCommercial(seller, 'FILE_WRITE', { ...draft, fileKind: 'IDENTIDAD' })).toThrow();
    expect(() => authorizeCommercial(seller, 'FILE_WRITE', { ...draft, fileKind: 'CERTIFICADO' })).not.toThrow();
    expect(() => authorizeCommercial(seller, 'ARTICLE_DELETE', draft)).not.toThrow();
    expect(() => authorizeCommercial(seller, 'ARTICLE_DELETE', { ...draft, status: 'REQUIERE_CORRECCIONES' })).toThrow();
    expect(() => assertEditableArticle({ status: 'BORRADOR', version: 2 }, 1)).toThrow();
  });

  it('restringe decisiones al verificador asignado y gestión al administrador con MFA', () => {
    const verifier: Actor = { ...seller, userId: 'verifier', roles: ['VERIFICADOR'] };
    const review = { verifierId: 'somebody-else', status: 'PENDIENTE' };
    expect(() => authorizeCommercial(verifier, 'REVIEW_DECIDE', review)).toThrow();
    expect(() => authorizeCommercial(verifier, 'REVIEW_DECIDE', { ...review, verifierId: verifier.userId })).not.toThrow();
    expect(() => authorizeCommercial(verifier, 'REVIEW_DECIDE', { verifierId: verifier.userId, status: 'APROBADO' })).toThrow();
    expect(() => authorizeCommercial(admin, 'REVIEW_ASSIGN', { status: 'PENDIENTE_REVISION' })).not.toThrow();
    expect(() => authorizeCommercial(admin, 'REVIEW_ASSIGN', { status: 'APROBADO' })).toThrow();
    expect(() => authorizeCommercial(admin, 'AUCTION_MANAGE', {})).not.toThrow();
    expect(() => authorizeCommercial({ ...admin, amr: ['pwd'] }, 'AUCTION_MANAGE', {})).toThrow();
    expect(() => authorizeCommercial({ ...admin, roles: ['ADMIN_SUBASTAS', 'AUDITOR'] }, 'REPORT_READ', {})).toThrow();
    expect(() => authorizeCommercial({ ...seller, roles: ['COMPRADOR'] }, 'ORDER_READ', { buyerId: 'somebody-else' })).toThrow();
    expect(() => authorizeCommercial(seller, 'ORDER_READ', { sellerId: seller.userId })).toThrow();
    expect(() => authorizeCommercial(seller, 'DELIVERY_READ', { sellerId: seller.userId })).not.toThrow();
  });

  it('separa las lecturas de las partes de las acciones administrativas y deniega acciones desconocidas', () => {
    const buyer: Actor = { ...seller, userId: 'buyer-1', roles: ['COMPRADOR'] };
    const transaction = { buyerId: buyer.userId, sellerId: seller.userId };
    expect(() => authorizeCommercial(buyer, 'ORDER_READ', transaction)).not.toThrow();
    expect(() => authorizeCommercial(buyer, 'AUCTION_READ_PRIVATE', transaction)).not.toThrow();
    expect(() => authorizeCommercial(buyer, 'DELIVERY_READ', { ...transaction, buyerId: 'other-buyer' })).toThrow();
    expect(() => authorizeCommercial({ ...seller, roles: [] }, 'ARTICLE_READ', draft)).toThrow();
    const managedActions = ['ORDER_MANAGE', 'DELIVERY_MANAGE', 'DISPUTE_MANAGE', 'REPORT_READ'] as const;
    for (const action of managedActions) {
      expect(() => authorizeCommercial(admin, action, transaction)).not.toThrow();
      expect(() => authorizeCommercial(buyer, action, transaction)).toThrow();
      expect(() => authorizeCommercial({ ...admin, amr: ['mfa'] }, action, transaction)).toThrow();
    }
    expect(() => authorizeCommercial(admin, 'UNRECOGNIZED' as CommercialAction, {})).toThrow();
  });
});
