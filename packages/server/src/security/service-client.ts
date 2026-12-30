import type { ServiceName } from '@pf/contracts';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { correlationIdFrom } from '../app.js';
import { HttpError } from '../errors.js';
import { isPeerAllowed } from '../internal-access.js';
import { clientTlsOptions, loadTlsMaterial } from '../tls.js';
import type { ServiceClientConfig } from './types.js';

const ports: Record<ServiceName, number> = { identity: 4101, commercial: 4102, messaging: 4103, audit: 4104 };
const MAX_RESPONSE_BYTES = 256 * 1024;

export class ServiceResponseError extends Error {
  constructor(readonly status: number) {
    super('El servicio respondió con un estado inesperado.');
  }
}

export function identityUnavailable(): HttpError {
  return new HttpError(503, 'IDENTITY_UNAVAILABLE', 'La autorización no está disponible temporalmente.');
}

interface ServiceRequest {
  method?: 'GET' | 'POST';
  body?: object;
  correlationId?: string;
}

/** mTLS supplies service identity. Unencrypted development traffic is limited to loopback. */
export function serviceClient(target: ServiceName, config: ServiceClientConfig) {
  const environment = config.environment ?? process.env;
  const secure = config.tlsDirectory !== null;
  const url = new URL(environment[`${target.toUpperCase()}_INTERNAL_URL`] ??
    `${secure ? 'https' : 'http'}://${secure ? target : '127.0.0.1'}:${ports[target]}`);
  const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
    (secure ? url.protocol !== 'https:' : config.env === 'production' || url.protocol !== 'http:' || !isLoopback)) {
    throw new Error(`URL interna inválida para ${target}.`);
  }
  const tls = config.tlsDirectory ? clientTlsOptions(loadTlsMaterial(config.tlsDirectory)) : undefined;
  const timeoutMs = config.timeoutMs ?? 2500;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15_000) {
    throw new Error('Timeout interno fuera del intervalo permitido.');
  }

  return {
    url,
    async request(path: string, options: ServiceRequest = {}): Promise<unknown> {
      const destination = new URL(path, url);
      if (!path.startsWith('/internal/') || !destination.pathname.startsWith('/internal/') ||
        destination.origin !== url.origin || destination.hash || !isPeerAllowed(target, config.service, destination.pathname)) {
        throw new HttpError(403, 'FORBIDDEN', 'El cliente de servicio no está autorizado.');
      }
      const payload = options.body === undefined ? undefined : JSON.stringify(options.body);
      const transport = secure ? httpsRequest : httpRequest;
      try {
        return await new Promise<unknown>((resolve, reject) => {
          const request = transport(destination, {
            ...tls,
            signal: AbortSignal.timeout(timeoutMs),
            method: options.method ?? 'GET',
            headers: {
              accept: 'application/json',
              'x-request-id': correlationIdFrom(options.correlationId),
              ...(payload === undefined ? {} : {
                'content-type': 'application/json',
                'content-length': Buffer.byteLength(payload),
              }),
            },
          }, (response) => {
            response.on('error', reject);
            if (response.statusCode !== 200) {
              response.resume();
              reject(new ServiceResponseError(response.statusCode ?? 503));
              return;
            }
            const chunks: Buffer[] = [];
            let bytes = 0;
            response.on('data', (chunk: Buffer) => {
              bytes += chunk.length;
              if (bytes > MAX_RESPONSE_BYTES) {
                response.destroy(new Error('Respuesta interna demasiado grande.'));
                return;
              }
              chunks.push(chunk);
            });
            response.on('end', () => {
              try {
                resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown);
              } catch (error) {
                reject(error);
              }
            });
          });
          request.on('error', reject);
          request.end(payload);
        });
      } catch (error) {
        if (error instanceof ServiceResponseError) throw error;
        throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'El servicio interno no está disponible temporalmente.');
      }
    },
  };
}
