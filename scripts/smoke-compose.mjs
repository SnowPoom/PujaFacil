/**
 * Verifica J1 sobre el entorno levantado con `docker compose up --build -d`: npm run smoke:compose
 * Solo consulta y publica un evento de prueba propio; no borra datos ni volúmenes.
 */
import { execFile } from 'node:child_process';
import { request } from 'node:https';
import { join } from 'node:path';
import { promisify } from 'node:util';

const root = join(import.meta.dirname, '..');
const run = promisify(execFile);
const services = { identity: 4101, commercial: 4102, messaging: 4103, audit: 4104 };
const names = Object.keys(services);

const compose = async (...args) => (await run('docker', ['compose', ...args], { cwd: root, timeout: 45_000 })).stdout;
/** Exige una denegación explícita: un error de Docker o del propio comando no cuenta como rechazo. */
const denied = async (...args) => {
  const output = (await compose('exec', '-T', ...args)).trim();
  return output === 'denegado' || `respuesta: ${output || 'vacía'}`;
};
const psql = (service, sql) =>
  compose('exec', '-T', `db-${service}`, 'sh', '-c', `PGPASSWORD="$POSTGRES_PASSWORD" psql -U postgres -d pf_${service} -Atc "$0"`, sql);

function get(path, { host = 'localhost', port = Number(process.env.HTTPS_PORT ?? 443) } = {}) {
  return new Promise((resolve, reject) => {
    // El certificado público de desarrollo se comprueba aparte; aquí interesa la respuesta del gateway.
    const req = request({ host, port, path, rejectUnauthorized: false, timeout: 10_000 }, (response) => {
      let body = '';
      response.on('data', (chunk) => (body += chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

/** Ejecuta código en el contenedor de un servicio, con su certificado y su red. */
const node = (service, code) => compose('exec', '-T', service, 'node', '--input-type=module', '-e', code);
const internalGet = (from, url) =>
  node(
    from,
    `import {request} from 'node:https';import {readFileSync as r} from 'node:fs';
     request('${url}',{ca:r('/tls/ca.crt'),cert:r('/tls/tls.crt'),key:r('/tls/tls.key')},x=>{console.log(x.statusCode);x.resume()}).end()`,
  ).then((output) => Number(output.trim()));

const isPermanent = (item) => !/^(init|migrate)-/.test(item.Service);
const listContainers = async () =>
  (await compose('ps', '-a', '--format', 'json')).trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));

// El primer arranque de Keycloak importa el realm y puede tardar unos minutos en un portátil.
const deadline = Date.now() + 240_000;
let containers = await listContainers();
while (containers.some((item) => isPermanent(item) && item.Health !== 'healthy') && Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 3_000));
  containers = await listContainers();
}
if (containers.length === 0) {
  console.error('El entorno no está levantado: ejecuta docker compose up --build -d');
  process.exit(1);
}
const container = (service) => containers.find((item) => item.Service === service);

const checks = {
  'migradores e inicializadores terminaron con código 0': () =>
    ['init-certs', 'init-rabbitmq', ...names.map((name) => `migrate-${name}`)].every(
      (name) => container(name)?.State === 'exited' && container(name)?.ExitCode === 0,
    ),
  'contenedores permanentes saludables': () => {
    const bad = containers.filter((item) => isPermanent(item) && item.Health !== 'healthy');
    return bad.length === 0 || `no saludables: ${bad.map((item) => item.Service).join(', ')}`;
  },
  'solo el gateway publica puertos': () => {
    const open = containers.filter((item) => item.Publishers?.some((port) => port.PublishedPort > 0));
    return open.length === 1 && open[0].Service === 'gateway';
  },
  'cuatro bases distintas con sus migraciones': async () => {
    const results = await Promise.all(
      names.map((name) => psql(name, 'SELECT current_database(), count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL')),
    );
    return results.every((row, index) => new RegExp(`^pf_${names[index]}\\|[1-9]`).test(row.trim()));
  },
  'el rol de aplicación no puede crear tablas': async () => {
    const results = await Promise.all(
      names.map((name) => psql(name, `SELECT has_schema_privilege('pf_${name}_app', 'public', 'CREATE')`)),
    );
    return results.every((value) => value.trim() === 'f');
  },
  'audit: la aplicación no modifica ni borra y el lector no inserta': async () => {
    const table = `'public."ProcessedEvent"'`;
    const value = await psql(
      'audit',
      `SELECT has_table_privilege('pf_audit_app', ${table}, 'UPDATE'), has_table_privilege('pf_audit_app', ${table}, 'DELETE'), has_table_privilege('pf_audit_reader', ${table}, 'INSERT'), has_table_privilege('pf_audit_app', ${table}, 'INSERT')`,
    );
    return value.trim() === 'f|f|f|t';
  },
  'PostgreSQL rechaza conexiones de red sin TLS': () =>
    denied(
      'db-identity',
      'sh',
      '-c',
      'PGPASSWORD="$APP_PASSWORD" psql "host=db-identity dbname=pf_identity user=pf_identity_app sslmode=disable" -c "SELECT 1" 2>&1 | grep -q "no encryption" && echo denegado',
    ),
  'un servicio no alcanza la base de otro': () =>
    denied(
      'commercial',
      'node',
      '-e',
      "require('dns').lookup('db-identity',(error)=>console.log(error?.code==='ENOTFOUND'||error?.code==='EAI_AGAIN'?'denegado':'alcanzable'))",
    ),
  'TLS mutuo: se rechaza a un cliente sin certificado': () =>
    denied(
      'commercial',
      'node',
      '-e',
      "require('https').get({host:'identity',port:4101,path:'/health',ca:require('fs').readFileSync('/tls/ca.crt')},()=>console.log('aceptado')).on('error',(e)=>console.log(/CERTIFICATE_REQUIRED|ECONNRESET/i.test(e.code)?'denegado':e.code))",
    ),
  '/internal: solo los servicios del contrato': async () => {
    const url = 'https://identity:4101/internal/users/x/roles';
    const [allowed, refused] = await Promise.all([internalGet('commercial', url), internalGet('audit', url)]);
    return (allowed === 501 || allowed < 400 || allowed === 404) && refused === 403 ? true : `commercial ${allowed}, audit ${refused}`;
  },
  'gateway: SPA, API y prefijos preservados': async () => {
    const [spa, deep, ...apis] = await Promise.all([
      get('/'),
      get('/subastas/lote-1'),
      ...names.map((name) => get(`/api/${name}/docs/json`)),
    ]);
    return (
      (spa.status === 200 && deep.body === spa.body && apis.every((api) => api.status === 200)) ||
      `SPA ${spa.status}, APIs ${apis.map((api) => api.status).join(',')}`
    );
  },
  'rutas internas inaccesibles desde el gateway': async () => {
    const paths = ['/internal/authorize', '/metrics', '/health', '/ready', '/api/identity/internal/authorize', '/api/desconocida', '/auth/admin/'];
    const responses = await Promise.all(paths.map((path) => get(path)));
    const leaks = paths.filter((_, index) => responses[index].status !== 404);
    return leaks.length === 0 || `responden: ${leaks.join(', ')}`;
  },
  'Keycloak publica solo el realm de la aplicación': async () => {
    const [realm, master] = await Promise.all([
      get('/auth/realms/pujafacil/.well-known/openid-configuration'),
      get('/auth/realms/master/.well-known/openid-configuration'),
    ]);
    return realm.status === 200 && master.status === 404 && !master.body.includes('"issuer"') && JSON.parse(realm.body).issuer.endsWith('/auth/realms/pujafacil');
  },
  'métricas por ruta templada': async () => {
    const output = await node(
      'identity',
      `import {request} from 'node:https';import {readFileSync as r} from 'node:fs';
       request('https://localhost:4101/metrics',{ca:r('/tls/ca.crt'),cert:r('/tls/tls.crt'),key:r('/tls/tls.key')},x=>x.pipe(process.stdout)).end()`,
    );
    return /http_requests_total\{/.test(output) && /outbox_pending_events/.test(output);
  },
  'outbox: de la transacción a la cola por AMQPS': async () => {
    const eventId = (
      await node(
        'identity',
        `import {appendAuditEvent} from '@pf/server';import {createDatabase} from './dist/infrastructure/prisma.js';
         const db=createDatabase(process.env.IDENTITY_DATABASE_URL);
         console.log(await db.$transaction(tx=>appendAuditEvent(tx,{source:'identity',action:'SMOKE_TEST',resourceType:'smoke',result:'EXITO',correlationId:'smoke-compose'})));
         await db.$disconnect()`,
      )
    ).trim();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const published = await psql('identity', `SELECT "publishedAt" IS NOT NULL FROM "OutboxEvent" WHERE id = '${eventId}'`);
      if (published.trim() === 't') return true;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    return `evento ${eventId} sin publicar`;
  },
};

const results = await Promise.all(
  Object.entries(checks).map(async ([name, check]) => {
    try {
      return [name, await check()];
    } catch (error) {
      return [name, String(error.stderr || error.message).trim().split('\n').at(-1)];
    }
  }),
);
for (const [name, result] of results) console.log(`${result === true ? 'OK   ' : 'FALLO'} ${name}${typeof result === 'string' ? ` — ${result}` : ''}`);
process.exit(results.every(([, result]) => result === true) ? 0 : 1);
