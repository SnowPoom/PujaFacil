import type { Actor, ArticleStatus, AuditRecord, FileKind, FileStatus } from '@pf/contracts';
import { appendAuditEvent, HttpError, type OutboxTransaction } from '@pf/server';
import { hasMfa } from '@pf/server/security/types';

export type CommercialAction =
  | 'ARTICLE_LIST_OWN' | 'ARTICLE_READ' | 'ARTICLE_WRITE' | 'ARTICLE_SUBMIT' | 'ARTICLE_DELETE'
  | 'FILE_READ' | 'FILE_WRITE' | 'REVIEW_ASSIGN' | 'REVIEW_READ' | 'REVIEW_DECIDE'
  | 'AUCTION_MANAGE' | 'AUCTION_READ_PRIVATE' | 'ORDER_READ' | 'ORDER_MANAGE'
  | 'DELIVERY_READ' | 'DELIVERY_MANAGE' | 'DISPUTE_MANAGE' | 'REPORT_READ';

export interface CommercialResource {
  scope?: 'public' | 'history';
  ownerId?: string;
  verifierId?: string;
  buyerId?: string;
  sellerId?: string;
  status?: string;
  version?: number;
  articleId?: string;
  auctionId?: string;
  fileKind?: FileKind;
  fileStatus?: FileStatus;
}

const publicArticle = (status?: string): boolean => status === 'APROBADO' || status === 'ASOCIADO_SUBASTA';
const editableArticle = (status?: string): boolean => status === 'BORRADOR' || status === 'REQUIERE_CORRECCIONES';

function canAccess(actor: Actor | null, action: CommercialAction, resource: CommercialResource): boolean {
  if (action === 'ARTICLE_READ' && resource.scope === 'public') return publicArticle(resource.status);
  if (action === 'FILE_READ' && resource.fileKind === 'FOTO' && publicArticle(resource.status) &&
    resource.fileStatus === 'APROBADO') return true;
  if (!actor || actor.status !== 'ACTIVA' || actor.roles.includes('AUDITOR')) return false;

  const administrator = actor.roles.includes('ADMIN_SUBASTAS') && hasMfa(actor);
  const owner = actor.roles.includes('VENDEDOR') && resource.ownerId === actor.userId;
  const seller = actor.roles.includes('VENDEDOR') && resource.sellerId === actor.userId;
  const buyer = actor.roles.includes('COMPRADOR') && resource.buyerId === actor.userId;
  const assigned = actor.roles.includes('VERIFICADOR') && resource.verifierId === actor.userId;
  switch (action) {
    case 'ARTICLE_LIST_OWN':
      return owner;
    case 'ARTICLE_READ':
      return owner || assigned || administrator;
    case 'ARTICLE_WRITE':
    case 'ARTICLE_SUBMIT':
      return owner && editableArticle(resource.status);
    case 'ARTICLE_DELETE':
      return owner && resource.status === 'BORRADOR';
    case 'FILE_READ':
      return (resource.fileKind === 'FOTO' || resource.fileKind === 'CERTIFICADO') &&
        (resource.fileStatus === 'DISPONIBLE' || resource.fileStatus === 'APROBADO') &&
        (owner || assigned || administrator);
    case 'FILE_WRITE':
      return owner && editableArticle(resource.status) &&
        (resource.fileKind === 'FOTO' || resource.fileKind === 'CERTIFICADO');
    case 'REVIEW_READ':
      return assigned || administrator || (owner && resource.scope === 'history');
    case 'REVIEW_DECIDE':
      return assigned && resource.status === 'PENDIENTE';
    case 'REVIEW_ASSIGN':
      return administrator && resource.status === 'PENDIENTE_REVISION';
    case 'AUCTION_READ_PRIVATE':
    case 'DELIVERY_READ':
      return buyer || seller || administrator;
    case 'ORDER_READ':
      return buyer || administrator;
    case 'AUCTION_MANAGE':
    case 'ORDER_MANAGE':
    case 'DELIVERY_MANAGE':
    case 'DISPUTE_MANAGE':
    case 'REPORT_READ':
      return administrator;
    default:
      return false;
  }
}

/** Pass only trusted DB state. Recheck authorization and the update predicate inside the transaction. */
export function authorizeCommercial(actor: Actor | null, action: CommercialAction, resource: CommercialResource): void {
  if (!canAccess(actor, action, resource)) {
    throw new HttpError(403, 'FORBIDDEN', 'No tienes permiso para esta operación.');
  }
}

export function assertEditableArticle(article: { status: ArticleStatus; version: number }, expectedVersion: number): void {
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 ||
    !editableArticle(article.status) || article.version !== expectedVersion) {
    throw new HttpError(409, 'ARTICLE_CONFLICT', 'El estado o la versión del artículo cambió.');
  }
}

export type CommercialAuditReason =
  | 'ROLE_REQUIRED' | 'MFA_REQUIRED' | 'NOT_OWNER' | 'NOT_ASSIGNED' | 'INVALID_STATE'
  | 'VERSION_CONFLICT' | 'FILE_REJECTED' | 'INTEGRITY_FAILED' | 'DEPENDENCY_UNAVAILABLE';

export function recordCommercialAudit(
  tx: OutboxTransaction,
  actor: Actor | null,
  action: string,
  resource: { type: 'ARTICLE' | 'FILE' | 'REVIEW' | 'AUCTION' | 'ORDER' | 'DELIVERY' | 'DISPUTE' | 'REPORT'; id?: string; correlationId: string },
  result: AuditRecord['result'],
  reasonCode?: CommercialAuditReason,
): Promise<string> {
  return appendAuditEvent(tx, {
    source: 'commercial',
    actorId: actor?.userId,
    action,
    resourceType: resource.type,
    resourceId: resource.id,
    correlationId: resource.correlationId,
    result,
    reasonCode,
  });
}
