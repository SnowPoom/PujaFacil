import { randomUUID } from 'node:crypto';
import { appendAuditEvent } from '@pf/server';
import type { Database } from '../../infrastructure/prisma.js';
import type { IdentityAccountsConfig } from '../accounts/config.js';
import { isMissingFile } from './storage.js';
import { documentContext, documentHash } from './service.js';

const reconciledStates = ['CUARENTENA', 'DISPONIBLE', 'APROBADO'] as const;

export async function reconcileIdentityDocuments(database: Database, config: IdentityAccountsConfig, now = new Date()) {
  const result = { removed: 0, compromised: 0, available: 0, rejected: 0 };
  // An upload is staged before its account transaction. Never remove files inside that window.
  const cutoff = new Date(now.getTime() - 60 * 60 * 1000);
  for await (const storageKey of config.storage.orphanCandidates(cutoff)) {
    const document = await database.identityDocument.findUnique({ where: { storageKey }, select: { id: true } });
    if (document) continue;
    await config.storage.remove(storageKey);
    result.removed++;
  }

  let after: string | undefined;
  while (true) {
    const documents = await database.identityDocument.findMany({
      where: { status: { in: [...reconciledStates] }, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' }, take: 100,
    });
    if (documents.length === 0) break;
    for (const document of documents) {
      after = document.id;
      let next: 'COMPROMETIDO' | 'DISPONIBLE' | 'RECHAZADO' | undefined;
      let reasonCode: 'FILE_MISSING' | 'INTEGRITY_FAILED' | 'MALWARE_DETECTED' | undefined;
      const stored = await config.storage.exists(document.storageKey)
        ? await config.storage.read(document.storageKey).catch((error: unknown) => {
          if (isMissingFile(error)) return null;
          throw error;
        })
        : null;
      if (stored === null) {
        next = 'COMPROMETIDO';
        reasonCode = 'FILE_MISSING';
      } else {
        const encryption = config.encryption();
        let bytes: Buffer | undefined;
        try {
          bytes = encryption.decrypt(stored, documentContext(document.userId, document.id, document.version));
        } catch {
          // A malformed envelope is treated as compromised without printing its contents.
        }
        if (!bytes || documentHash(bytes) !== document.hash) {
          next = 'COMPROMETIDO';
          reasonCode = 'INTEGRITY_FAILED';
        } else if (document.status === 'CUARENTENA' && config.scanConfigured) {
          const scan = await config.scan(bytes);
          if (scan === 'clean') next = 'DISPONIBLE';
          if (scan === 'infected') {
            next = 'RECHAZADO';
            reasonCode = 'MALWARE_DETECTED';
          }
        }
      }
      if (!next) continue;
      const status = next;
      const applied = await database.$transaction(async (tx) => {
        const change = await tx.identityDocument.updateMany({
          where: { id: document.id, status: document.status, storageKey: document.storageKey },
          data: { status },
        });
        if (change.count === 0) return false;
        // Promotion changes the verdict of an existing upload. Audit each upload only at creation.
        if (status !== 'DISPONIBLE') {
          await appendAuditEvent(tx, {
            source: 'identity', resourceId: document.id, resourceType: 'IdentityDocument', correlationId: randomUUID(),
            action: status === 'COMPROMETIDO' ? 'TAMPER' : 'FILE_REJECTED',
            result: status === 'COMPROMETIDO' ? 'ERROR' : 'DENEGADO',
            ...(reasonCode ? { reasonCode } : {}),
          });
        }
        return true;
      });
      if (applied) result[status === 'COMPROMETIDO' ? 'compromised' : status === 'RECHAZADO' ? 'rejected' : 'available']++;
    }
  }
  return result;
}
