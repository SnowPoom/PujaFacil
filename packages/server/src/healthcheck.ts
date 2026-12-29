/**
 * Comprobación de salud para Docker y Kubernetes: `node healthcheck.js <puerto> [/ready]`.
 * Es un comando porque el servidor exige certificado de cliente y una sonda HTTP simple no lo presenta.
 */
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { clientTlsOptions, loadTlsMaterial } from './tls.js';

const [port, path = '/ready'] = process.argv.slice(2);
const directory = process.env['TLS_DIRECTORY'];
const options = { host: 'localhost', port, path, timeout: 4_000 };

const request = directory
  ? httpsRequest({ ...options, ...clientTlsOptions(loadTlsMaterial(directory)) })
  : httpRequest(options);

request.on('response', (response) => process.exit(response.statusCode === 200 ? 0 : 1));
request.on('timeout', () => request.destroy(new Error('timeout')));
request.on('error', () => process.exit(1));
request.end();
