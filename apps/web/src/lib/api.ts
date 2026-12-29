/** Cliente HTTP de la SPA. Propietario: Leonel (L0/L1). Este archivo fija solo la interfaz pactada. */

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
}

/** Solicita una ruta relativa al gateway y devuelve `data` ya desempaquetado. */
export async function api<T>(path: string, _options: ApiOptions = {}): Promise<T> {
  throw new ApiError('NOT_IMPLEMENTED', `Cliente API pendiente (Leonel): ${path}`, 501);
}
