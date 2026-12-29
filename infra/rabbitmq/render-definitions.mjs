/**
 * Convierte topology.json en las definiciones que RabbitMQ carga al arrancar: exchanges, colas con
 * reintento y DLQ, y un usuario con permisos mínimos por servicio. Las contraseñas llegan por el
 * entorno y solo se escribe su hash. Uso: node render-definitions.mjs <destino> [uid] [gid]
 */
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, chownSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [target, uid, gid] = process.argv.slice(2);
if (!target) throw new Error('Indica el archivo de destino');

const topology = JSON.parse(readFileSync(join(import.meta.dirname, 'topology.json'), 'utf8'));
const { vhost } = topology;

/** Formato rabbit_password_hashing_sha256: base64(sal + SHA-256(sal + contraseña)). */
function hashPassword(password) {
  const salt = randomBytes(4);
  const digest = createHash('sha256').update(salt).update(password, 'utf8').digest();
  return Buffer.concat([salt, digest]).toString('base64');
}

function passwordOf({ name, passwordEnv }) {
  const password = process.env[passwordEnv];
  if (!password || password.startsWith('CAMBIAR')) throw new Error(`Falta ${passwordEnv} para ${name}`);
  return password;
}

const queue = (name, args) => ({ name, vhost, durable: true, auto_delete: false, arguments: args });
const binding = (source, destination, routingKey) => ({
  source,
  vhost,
  destination,
  destination_type: 'queue',
  routing_key: routingKey,
  arguments: {},
});

const queues = [];
const bindings = [];
for (const { name, bindings: sources } of topology.queues) {
  const deadLetterExchange = `pf.dlx.${name.split('.')[0]}`;
  // Rechazo → <cola>.retry → (TTL) → <cola>. Agotados los reintentos, el consumidor publica en <cola>.dlq.
  queues.push(
    queue(name, { 'x-dead-letter-exchange': deadLetterExchange, 'x-dead-letter-routing-key': `${name}.retry` }),
    queue(`${name}.retry`, {
      'x-message-ttl': topology.retryDelayMs,
      'x-dead-letter-exchange': '',
      'x-dead-letter-routing-key': name,
    }),
    queue(`${name}.dlq`, {}),
  );
  bindings.push(
    ...sources.flatMap(({ exchange, keys }) => keys.map((key) => binding(exchange, name, key))),
    binding(deadLetterExchange, `${name}.retry`, `${name}.retry`),
    binding(deadLetterExchange, `${name}.dlq`, `${name}.dlq`),
  );
}

const definitions = {
  vhosts: [{ name: vhost }],
  users: topology.users.map((user) => ({
    name: user.name,
    password_hash: hashPassword(passwordOf(user)),
    hashing_algorithm: 'rabbit_password_hashing_sha256',
    tags: [],
  })),
  permissions: topology.users.map(({ name, write, read }) => ({ user: name, vhost, configure: '^$', write, read })),
  topic_permissions: topology.users.map(({ name, eventKeys }) => ({
    user: name,
    vhost,
    exchange: 'pf.events.v1',
    write: eventKeys,
    read: '^$',
  })),
  exchanges: topology.exchanges.map(({ name, type }) => ({
    name,
    vhost,
    type,
    durable: true,
    auto_delete: false,
    internal: false,
    arguments: {},
  })),
  queues,
  bindings,
};

const temporary = `${target}.tmp`;
writeFileSync(temporary, JSON.stringify(definitions, null, 2), { mode: 0o600 });
if (uid && gid) chownSync(temporary, Number(uid), Number(gid));
chmodSync(temporary, 0o400);
renameSync(temporary, target);
console.log(`Definiciones de RabbitMQ: ${topology.users.length} usuarios, ${queues.length} colas`);
