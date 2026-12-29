import type { ServiceName } from '@pf/contracts';
import { z } from 'zod';

const DEFAULT_PORTS: Record<ServiceName, number> = {
  identity: 4101,
  commercial: 4102,
  messaging: 4103,
  audit: 4104,
};

const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

/** Variables que cada servicio lee con su prefijo. */
const OWN_VARIABLES = new Set(['DATABASE_URL', 'PORT', 'BROKER_URL']);

const serviceEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  LISTEN_HOST: z.string().min(1).default('127.0.0.1'),
  PUBLIC_ORIGIN: z.url().default('https://localhost'),
  ALLOW_PENDING_ROUTES: flag,
  SWAGGER_ENABLED: flag,
  TLS_DIRECTORY: z.string().min(1).optional(),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
  PORT: z.coerce.number().int().min(1).max(65535),
  BROKER_URL: z.string().regex(/^amqps?:\/\//).optional(),
});

export interface BrokerConfig {
  url: string;
  /** Usuario AMQP del servicio; RabbitMQ lo valida como user_id de cada mensaje. */
  username: string;
  tlsDirectory: string | null;
}

export interface ServiceConfig {
  service: ServiceName;
  env: 'development' | 'test' | 'production';
  logLevel: string;
  listenHost: string;
  port: number;
  publicOrigin: string;
  databaseUrl: string;
  allowPendingRoutes: boolean;
  swaggerEnabled: boolean;
  /** Directorio con ca.crt, tls.crt y tls.key. null solo en desarrollo o pruebas. */
  tlsDirectory: string | null;
  broker: BrokerConfig | null;
}

/** En producción todo canal interno va cifrado y verificado; un descuido de configuración impide arrancar. */
function assertSecureChannels(service: ServiceName, databaseUrl: string, brokerUrl?: string, tlsDirectory?: string): void {
  const database = new URL(databaseUrl).searchParams;
  const problems = [
    ...(tlsDirectory ? [] : ['TLS_DIRECTORY es obligatorio']),
    ...(brokerUrl?.startsWith('amqps://') ? [] : ['el broker debe usar amqps://']),
    ...(database.get('sslmode') === 'require' && database.get('sslaccept') === 'strict'
      ? []
      : ['la base de datos debe usar sslmode=require y sslaccept=strict']),
  ];
  if (problems.length > 0) throw new Error(`Configuración insegura de ${service}: ${problems.join('; ')}`);
}

/**
 * Lee la configuración del servicio. Las variables propias llevan el prefijo del servicio
 * (IDENTITY_DATABASE_URL, COMMERCIAL_PORT…) para que ninguno pueda tomar por error la BD de otro.
 */
export function loadServiceConfig(service: ServiceName, env: NodeJS.ProcessEnv = process.env): ServiceConfig {
  const prefix = service.toUpperCase();
  const parsed = serviceEnvSchema.safeParse({
    ...env,
    DATABASE_URL: env[`${prefix}_DATABASE_URL`],
    BROKER_URL: env[`${prefix}_BROKER_URL`],
    PORT: env[`${prefix}_PORT`] ?? DEFAULT_PORTS[service],
  });
  if (!parsed.success) {
    // Solo se informan nombres de variables: los valores pueden contener secretos.
    const names = parsed.error.issues
      .map((issue) => issue.path.join('.'))
      .map((name) => (OWN_VARIABLES.has(name) ? `${prefix}_${name}` : name));
    throw new Error(`Configuración inválida de ${service}. Revisa: ${[...new Set(names)].join(', ')}`);
  }

  const values = parsed.data;
  const isProduction = values.NODE_ENV === 'production';
  if (isProduction) assertSecureChannels(service, values.DATABASE_URL, values.BROKER_URL, values.TLS_DIRECTORY);
  const tlsDirectory = values.TLS_DIRECTORY ?? null;

  return {
    service,
    env: values.NODE_ENV,
    logLevel: values.LOG_LEVEL,
    listenHost: values.LISTEN_HOST,
    port: values.PORT,
    publicOrigin: values.PUBLIC_ORIGIN,
    databaseUrl: values.DATABASE_URL,
    // Fuera de producción los stubs 501 están permitidos; en producción exigen habilitación explícita.
    allowPendingRoutes: !isProduction || values.ALLOW_PENDING_ROUTES,
    swaggerEnabled: !isProduction || values.SWAGGER_ENABLED,
    tlsDirectory,
    broker: values.BROKER_URL
      ? { url: values.BROKER_URL, username: decodeURIComponent(new URL(values.BROKER_URL).username), tlsDirectory }
      : null,
  };
}
