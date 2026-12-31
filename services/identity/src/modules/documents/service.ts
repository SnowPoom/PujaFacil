import { createHash, randomUUID } from 'node:crypto';
import { HttpError } from '@pf/server';
import { sanitizeUpload, type FileUpload, type SanitizedFile } from '@pf/server/security/files';
import type { Database } from '../../infrastructure/prisma.js';
import type { IdentityEncryption } from '../crypto/encryption.js';
import type { DocumentScanner } from './scanner.js';
import type { DocumentStorage } from './storage.js';

export interface StoredDocument {
  id: string;
  version: number;
  storageKey: string;
  status: 'CUARENTENA' | 'DISPONIBLE' | 'APROBADO';
  hash: string;
  mimeType: SanitizedFile['mimeType'];
}

export const documentHash = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
export const documentContext = (userId: string, id: string, version: number) =>
  [userId, 'document', id, version] as const;

export function createIdentityDocuments(storage: DocumentStorage, scan: DocumentScanner) {
  const storageFailure = () => new HttpError(503, 'FILE_STORAGE_UNAVAILABLE', 'No se pudo guardar el documento.');

  const persist = async (
    userId: string,
    version: number,
    file: SanitizedFile,
    status: StoredDocument['status'],
    encryption: IdentityEncryption,
  ): Promise<StoredDocument> => {
    const id = randomUUID();
    const storageKey = randomUUID();
    try {
      await storage.write(storageKey, encryption.encrypt(file.bytes, documentContext(userId, id, version)));
    } catch {
      throw storageFailure();
    }
    return { id, version, storageKey, status, hash: documentHash(file.bytes), mimeType: file.mimeType };
  };

  return {
    async stage(userId: string, version: number, upload: FileUpload, encryption: IdentityEncryption): Promise<StoredDocument> {
      const file = await sanitizeUpload(upload, 'IDENTIDAD');
      const result = await scan(upload.bytes);
      if (result === 'infected') throw new HttpError(400, 'FILE_REJECTED', 'El documento no pasó la revisión de seguridad.');
      return persist(userId, version, file, result === 'clean' ? 'DISPONIBLE' : 'CUARENTENA', encryption);
    },
    /** Used by the explicitly invoked seed, with a generated fixture rather than a public upload. */
    async stageFixture(userId: string, upload: FileUpload, approved: boolean, encryption: IdentityEncryption): Promise<StoredDocument> {
      const file = await sanitizeUpload(upload, 'IDENTIDAD');
      return persist(userId, 1, file, approved ? 'APROBADO' : 'DISPONIBLE', encryption);
    },
    async compensate(database: Database, uploaded: StoredDocument): Promise<void> {
      // A failed response can follow a successful commit. Keep the encrypted file if the DB cannot confirm its absence.
      try {
        const attached = await database.identityDocument.findUnique({
          where: { storageKey: uploaded.storageKey }, select: { id: true },
        });
        if (!attached) await storage.remove(uploaded.storageKey);
      } catch {
        // The reconciler retries orphan cleanup once storage and the database are both available.
      }
    },
  };
}

export type IdentityDocuments = ReturnType<typeof createIdentityDocuments>;
