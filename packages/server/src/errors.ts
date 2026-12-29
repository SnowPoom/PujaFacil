import type { ApiFailure, ApiSuccess } from '@pf/contracts';
import type { FastifyError, FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

/** Error de dominio con respuesta HTTP segura: `message` llega al cliente, no incluir detalles internos. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const success = <T>(data: T): ApiSuccess<T> => ({ ok: true, data });
export const failure = (code: string, message: string): ApiFailure => ({ ok: false, error: { code, message } });

const CLIENT_ERRORS: Record<number, [code: string, message: string]> = {
  401: ['UNAUTHENTICATED', 'Inicia sesión para continuar.'],
  403: ['FORBIDDEN', 'No tienes permiso para esta operación.'],
  404: ['NOT_FOUND', 'El recurso no existe o no está disponible.'],
  409: ['CONFLICT', 'La operación entra en conflicto con el estado actual.'],
  413: ['PAYLOAD_TOO_LARGE', 'El contenido supera el tamaño permitido.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'El formato del contenido no está permitido.'],
  429: ['RATE_LIMITED', 'Demasiadas solicitudes. Intenta más tarde.'],
};

/**
 * Datos de un error aptos para logs. Se omite `message` porque Prisma y otros clientes
 * incluyen en él los argumentos de la consulta, que pueden contener datos personales.
 */
export function safeError(error: unknown): { type: string; code?: string; frames?: string[] } {
  if (!(error instanceof Error)) return { type: typeof error };
  const code = (error as { code?: unknown }).code;
  const frames = error.stack
    ?.split('\n')
    .filter((line) => /^\s+at /.test(line))
    .slice(0, 8)
    .map((line) => line.trim());
  return { type: error.name, ...(typeof code === 'string' ? { code } : {}), ...(frames ? { frames } : {}) };
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) => {
    void reply.code(404).send(failure('NOT_FOUND', 'El recurso no existe o no está disponible.'));
  });

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send(failure(error.code, error.message));
    }
    if (error instanceof ZodError) {
      const fields = [...new Set(error.issues.map((issue) => issue.path.join('.')).filter(Boolean))];
      const detail = fields.length > 0 ? ` Revisa: ${fields.join(', ')}.` : '';
      return reply.code(400).send(failure('VALIDATION_ERROR', `Los datos enviados no son válidos.${detail}`));
    }
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      const [code, message] = CLIENT_ERRORS[status] ?? ['VALIDATION_ERROR', 'Los datos enviados no son válidos.'];
      return reply.code(CLIENT_ERRORS[status] ? status : 400).send(failure(code, message));
    }
    request.log.error({ error: safeError(error) }, 'Error no controlado');
    return reply.code(500).send(failure('INTERNAL_ERROR', 'No se pudo completar la operación.'));
  });
}
