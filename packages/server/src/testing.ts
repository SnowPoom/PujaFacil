import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { ServiceName } from '@pf/contracts';

/** Servidor desechable de compose.test.yml. No se lee .env para no tocar nunca una base real. */
const TEST_SERVER = 'postgresql://postgres:test@127.0.0.1:55432';

export interface TestDatabase {
  url: string;
  drop: () => Promise<void>;
}

/** Crea una base de nombre único en el servidor de pruebas y aplica las migraciones del servicio. */
export async function createTestDatabase(service: ServiceName, serviceRoot: URL): Promise<TestDatabase> {
  const cwd = fileURLToPath(serviceRoot);
  const name = `pf_${service}_test_${randomBytes(4).toString('hex')}`;
  const url = `${TEST_SERVER}/${name}?schema=public`;
  const requireFromService = createRequire(pathToFileURL(`${cwd}/package.json`));
  const prisma = (args: string[], input?: string) =>
    execFileSync(process.execPath, [requireFromService.resolve('prisma/build/index.js'), ...args], {
      cwd,
      env: { ...process.env, [`${service.toUpperCase()}_DATABASE_URL`]: url },
      stdio: ['pipe', 'pipe', 'inherit'],
      ...(input === undefined ? {} : { input }),
    });

  // `migrate deploy` crea la base si no existe.
  prisma(['migrate', 'deploy']);
  return {
    url,
    drop: async () => {
      prisma(['db', 'execute', '--stdin', '--url', `${TEST_SERVER}/postgres`], `DROP DATABASE "${name}" WITH (FORCE);`);
    },
  };
}
