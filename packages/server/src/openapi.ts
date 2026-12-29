import { readFile } from 'node:fs/promises';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import { parse } from 'yaml';

type Section = Record<string, unknown>;

export interface OpenApiDocument {
  openapi: string;
  info: { title: string; version: string };
  paths: Record<string, Record<string, unknown>>;
  components?: Record<string, Section>;
  [key: string]: unknown;
}

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete']);

function mergeInto(target: Section, source: Section, file: string): void {
  for (const [key, value] of Object.entries(source)) {
    if (key in target) throw new Error(`OpenAPI duplicado en ${file}: ${key}`);
    target[key] = value;
  }
}

/**
 * Carga openapi.yaml. Si declara `x-fragments`, une los `paths` y `components` de cada archivo:
 * así cada propietario edita solo su fragmento y el documento servido es único.
 */
export async function loadOpenApi(file: URL): Promise<OpenApiDocument> {
  const document = parse(await readFile(file, 'utf8')) as OpenApiDocument & { 'x-fragments'?: string[] };
  const fragments = document['x-fragments'] ?? [];
  delete document['x-fragments'];
  document.paths ??= {};

  for (const relative of fragments) {
    const fragment = parse(await readFile(new URL(relative, file), 'utf8')) as Partial<OpenApiDocument> | null;
    mergeInto(document.paths, fragment?.paths ?? {}, relative);
    for (const [name, section] of Object.entries(fragment?.components ?? {})) {
      document.components ??= {};
      mergeInto((document.components[name] ??= {}), section, relative);
    }
  }
  return document;
}

/** Publica Swagger UI en `/api/<servicio>/docs`, accesible por el gateway. */
export async function registerOpenApi(app: FastifyInstance, file: URL): Promise<void> {
  if (!app.pf.config.swaggerEnabled) return;
  const document = await loadOpenApi(file);
  await app.register(swagger, { mode: 'static', specification: { document: document as never } });
  await app.register(swaggerUi, { routePrefix: `/api/${app.pf.config.service}/docs`, staticCSP: true });
}

/** Diferencias entre las rutas públicas registradas y las documentadas. Vacío significa contrato en sincronía. */
export function openApiMismatches(app: FastifyInstance, document: OpenApiDocument): string[] {
  const docsPrefix = `/api/${app.pf.config.service}/docs`;
  const registered = new Set(
    [...app.pf.routes]
      .filter((route) => /^\S+ \/(api\/|ws$)/.test(route) && !route.includes(` ${docsPrefix}`))
      .map((route) => route.replace(/:(\w+)/g, '{$1}')),
  );
  const documented = new Set(
    Object.entries(document.paths).flatMap(([path, operations]) =>
      Object.keys(operations)
        .filter((method) => HTTP_METHODS.has(method))
        .map((method) => `${method.toUpperCase()} ${path}`),
    ),
  );
  return [
    ...[...registered].filter((route) => !documented.has(route)).map((route) => `sin documentar: ${route}`),
    ...[...documented].filter((route) => !registered.has(route)).map((route) => `sin registrar: ${route}`),
  ];
}
