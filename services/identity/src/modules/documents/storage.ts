import { lstat, mkdir, mkdtemp, open, readFile, readdir, rmdir, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'zod';

const storageKey = z.uuid();

export function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

export function createDocumentStorage(root: string) {
  const directory = resolve(root);
  const path = (key: string) => join(directory, storageKey.parse(key));
  const remove = async (key: string): Promise<void> => {
    try {
      await unlink(path(key));
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
  };
  return {
    async checkReady(): Promise<void> {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const probe = await mkdtemp(join(directory, '.ready-'));
      await rmdir(probe);
    },
    async write(key: string, envelope: string): Promise<void> {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      // Open exclusively so compensation never removes an existing file on collision.
      const handle = await open(path(key), 'wx', 0o600);
      try {
        try {
          await handle.writeFile(envelope, 'utf8');
          await handle.sync();
        } finally {
          await handle.close();
        }
      } catch (error) {
        await remove(key).catch(() => undefined);
        throw error;
      }
    },
    read: (key: string) => readFile(path(key), 'utf8'),
    async exists(key: string): Promise<boolean> {
      try {
        return (await lstat(path(key))).isFile();
      } catch (error) {
        if (isMissingFile(error)) return false;
        throw error;
      }
    },
    remove,
    async *orphanCandidates(before: Date): AsyncGenerator<string> {
      const entries = await readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
        if (isMissingFile(error)) return [];
        throw error;
      });
      for (const entry of entries) {
        if (!entry.isFile() || !storageKey.safeParse(entry.name).success) continue;
        const metadata = await lstat(path(entry.name)).catch((error: unknown) => {
          if (isMissingFile(error)) return undefined;
          throw error;
        });
        if (metadata && metadata.mtime < before) yield entry.name;
      }
    },
  };
}

export type DocumentStorage = ReturnType<typeof createDocumentStorage>;
