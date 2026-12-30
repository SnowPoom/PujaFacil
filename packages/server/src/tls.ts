import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TLSSocket, type SecureVersion } from 'node:tls';
import type { FastifyRequest } from 'fastify';

export interface TlsMaterial {
  ca: Buffer;
  cert: Buffer;
  key: Buffer;
}

const MIN_VERSION: SecureVersion = 'TLSv1.2';

/** Carga ca.crt, tls.crt y tls.key del directorio montado para este servicio. */
export function loadTlsMaterial(directory: string): TlsMaterial {
  const read = (name: string) => readFileSync(join(directory, name));
  return { ca: read('ca.crt'), cert: read('tls.crt'), key: read('tls.key') };
}

/** Servidor con TLS mutuo: solo conectan titulares de un certificado emitido por la CA interna. */
export const serverTlsOptions = (material: TlsMaterial) => ({
  ...material,
  minVersion: MIN_VERSION,
  requestCert: true,
  rejectUnauthorized: true,
});

/** Opciones para clientes HTTPS y AMQPS internos. La verificación del servidor nunca se desactiva. */
export const clientTlsOptions = (material: TlsMaterial) => ({
  ...material,
  minVersion: MIN_VERSION,
  rejectUnauthorized: true,
});

/** Nombre (CN) del certificado que presentó el par, o null si la conexión no usa TLS verificado. */
export function peerName(request: FastifyRequest): string | null {
  const socket = request.raw.socket;
  if (!(socket instanceof TLSSocket) || !socket.authorized) return null;
  const commonName = socket.getPeerCertificate().subject?.CN;
  return typeof commonName === 'string' ? commonName : null;
}
