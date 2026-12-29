import type { FastifyInstance } from 'fastify';
import { failure, safeError, success } from './errors.js';

const CHECK_TIMEOUT_MS = 2_000;

export type ReadinessCheck = () => Promise<void>;

export interface ReadinessOptions {
  /** Una dependencia no crítica se informa como degradada, pero no retira la instancia del tráfico. */
  critical?: boolean;
}

async function runWithTimeout(check: ReadinessCheck): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), CHECK_TIMEOUT_MS);
  });
  try {
    await Promise.race([check(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * /health indica que el proceso atiende; /ready, que sus dependencias críticas responden.
 * Se separan para que una BD caída retire la instancia del tráfico sin reiniciarla en bucle.
 */
export function registerHealth(
  app: FastifyInstance,
  checks: ReadonlyMap<string, { check: ReadinessCheck; critical: boolean }>,
): void {
  app.get('/health', async () => success({ status: 'up', service: app.pf.config.service }));

  app.get('/ready', async (request, reply) => {
    const results = await Promise.all(
      [...checks].map(async ([name, { check, critical }]) => {
        try {
          await runWithTimeout(check);
          return [name, 'up'] as const;
        } catch (error) {
          request.log.warn({ dependency: name, error: safeError(error) }, 'Dependencia no disponible');
          return [name, critical ? 'down' : 'degraded'] as const;
        }
      }),
    );
    const down = results.filter(([, status]) => status === 'down').map(([name]) => name);
    if (down.length > 0) {
      return reply.code(503).send(failure('NOT_READY', `Dependencias no disponibles: ${down.join(', ')}`));
    }
    return success({ status: 'ready', checks: Object.fromEntries(results) });
  });
}
