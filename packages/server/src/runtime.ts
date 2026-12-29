import type { FastifyInstance } from 'fastify';
import { safeError } from './errors.js';

/** Escucha y cierra de forma ordenada ante SIGTERM/SIGINT; los recursos se liberan en los hooks onClose. */
export async function startService(app: FastifyInstance): Promise<void> {
  const { listenHost, port } = app.pf.config;

  const shutdown = (signal: string) => {
    app.log.info({ signal }, 'Cerrando servicio');
    app.close().then(
      () => process.exit(0),
      (error: unknown) => {
        app.log.error({ error: safeError(error) }, 'Error al cerrar');
        process.exit(1);
      },
    );
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  await app.listen({ host: listenHost, port });
}
