import { accessToken, refresh } from './auth';

/** Cliente HTTP de la SPA. Propietario: Leonel (L0/L1). */

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** Se envía como JSON, salvo FormData para archivos. */
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  requestId?: string;
}

const DEFAULT_ERROR_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  429: 'TOO_MANY_REQUESTS',
  501: 'NOT_IMPLEMENTED',
  503: 'SERVICE_UNAVAILABLE',
};

const DEFAULT_ERROR_MESSAGES: Record<number, string> = {
  400: 'Los datos enviados no son válidos. Revisa el formulario e inténtalo de nuevo.',
  401: 'Tu sesión expiró o no has iniciado sesión. Vuelve a ingresar para continuar.',
  403: 'No tienes permisos para realizar esta acción.',
  404: 'El recurso solicitado no existe o no está disponible.',
  409: 'La operación entró en conflicto con el estado actual. Actualiza e inténtalo de nuevo.',
  429: 'Demasiadas solicitudes. Espera unos segundos e inténtalo nuevamente.',
  501: 'Esta funcionalidad aún no está disponible en el servidor.',
  503: 'El servicio no está disponible temporalmente. Inténtalo de nuevo en unos minutos.',
};

function defaultErrorCode(status: number): string {
  return DEFAULT_ERROR_CODES[status] ?? 'HTTP_ERROR';
}

function defaultErrorMessage(status: number): string {
  return (
    DEFAULT_ERROR_MESSAGES[status] ??
    'Ocurrió un error al comunicarse con el servidor. Inténtalo de nuevo.'
  );
}

function resolveGatewayPath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed || /^[a-z][a-z\d+\-.]*:/i.test(trimmed) || trimmed.startsWith('//')) {
    throw new ApiError(
      'INVALID_URL',
      'Ruta de solicitud inválida. Usa una ruta relativa al gateway.',
      400,
    );
  }
  return trimmed.startsWith('/') ? trimmed : `/api/${trimmed}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isApiFailure(value: unknown): value is { ok: false; error: { code: string; message: string } } {
  if (!isRecord(value) || value.ok !== false || !isRecord(value.error)) return false;
  return typeof value.error.code === 'string' && typeof value.error.message === 'string';
}

function isApiSuccess<T>(value: unknown): value is { ok: true; data: T } {
  return isRecord(value) && value.ok === true && 'data' in value;
}

async function parseJsonSafe(response: Response): Promise<unknown> {
  try {
    const raw = await response.text();
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function buildRequestInit(options: ApiOptions): RequestInit {
  const method = options.method ?? 'GET';
  const headers = new Headers(options.headers);
  const token = accessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.requestId) {
    headers.set('X-Request-Id', options.requestId);
  }

  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    // Deja que el navegador establezca Content-Type con el boundary multipart.
    headers.delete('Content-Type');
    body = options.body;
  } else if (options.body !== undefined) {
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    body = JSON.stringify(options.body);
  }

  return {
    method,
    headers,
    body,
    credentials: 'same-origin',
    signal: options.signal,
  };
}

function toApiError(status: number, payload: unknown): ApiError {
  if (isApiFailure(payload)) {
    const message = payload.error.message.trim() || defaultErrorMessage(status);
    const code = payload.error.code.trim() || defaultErrorCode(status);
    return new ApiError(code, message, status);
  }
  return new ApiError(defaultErrorCode(status), defaultErrorMessage(status), status);
}

/** Solicita una ruta relativa al gateway y devuelve `data` ya desempaquetado. */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const url = resolveGatewayPath(path);
  const method = options.method ?? 'GET';
  const canRetryAfterRefresh = method === 'GET' || Boolean(options.requestId);

  let retried = false;

  while (true) {
    let response: Response;
    try {
      response = await fetch(url, buildRequestInit(options));
    } catch (err) {
      if (options.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw new ApiError('ABORTED', 'La solicitud fue cancelada.', 0);
      }
      throw new ApiError(
        'NETWORK_ERROR',
        'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.',
        0,
      );
    }

    const payload = await parseJsonSafe(response);

    if (response.status === 401 && !retried) {
      retried = true;
      let refreshed: boolean;
      try {
        refreshed = await refresh();
      } catch {
        refreshed = false;
      }
      if (refreshed && canRetryAfterRefresh) {
        continue;
      }
      throw toApiError(401, payload);
    }

    if (!response.ok) {
      throw toApiError(response.status, payload);
    }

    if (isApiFailure(payload)) {
      throw toApiError(response.status, payload);
    }

    if (isApiSuccess<T>(payload)) {
      return payload.data;
    }

    throw new ApiError(
      'INVALID_RESPONSE',
      'La respuesta del servidor no tiene el formato esperado.',
      response.status,
    );
  }
}
