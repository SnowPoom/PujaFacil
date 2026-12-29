import type { FastifyInstance } from 'fastify';
import type { Broker } from './broker.js';
import { safeError } from './errors.js';
import { type OutboxPublisher, type OutboxStore, startOutboxPublisher } from './outbox.js';

export interface RuntimeDependencies {
  broker: Broker | null;
  /** Cliente Prisma de los servicios con tabla OutboxEvent. */
  outbox?: OutboxStore;
}

/**
 * Conecta el broker, inicia el outbox, escucha y cierra de forma ordenada ante SIGTERM/SIGINT.
 * Los recursos de la aplicación (BD y broker) se liberan en sus hooks onClose.
 */
export async function startService(app: FastifyInstance, { broker, outbox }: RuntimeDependencies): Promise<void> {
  const { listenHost, port } = app.pf.config;
  let publisher: OutboxPublisher | undefined;

  const shutdown = async (signal: string): Promise<void> => {
    app.log.info({ signal }, 'Cerrando servicio');
    try {
      await publisher?.stop();
      await app.close();
      process.exit(0);
    } catch (error) {
      app.log.error({ error: safeError(error) }, 'Error al cerrar');
      process.exit(1);
    }
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));

  if (broker) {
    await broker.start(app.log);
    if (outbox) publisher = startOutboxPublisher(outbox, broker, { log: app.log, metrics: app.pf.metrics });
  } else {
    app.log.warn('Sin broker configurado: los eventos permanecen en el outbox');
  }
  await app.listen({ host: listenHost, port });
}
