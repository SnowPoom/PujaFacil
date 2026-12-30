import { randomUUID } from 'node:crypto';
import {
  type AuditRecord,
  type EventEnvelope,
  type EventPayload,
  type EventType,
  parseEventEnvelope,
  type ServiceName,
} from '@pf/contracts';
import { Gauge, type Registry } from '@prometheus-io/client';
import type { FastifyBaseLogger } from 'fastify';
import type { EventPublisher } from './broker.js';
import { safeError } from './errors.js';

/** Columnas de la tabla OutboxEvent, igual en Identity, Commercial y Messaging. */
export interface OutboxRow {
  id: string;
  source: string;
  type: string;
  aggregateId: string;
  aggregateVersion: number;
  payload: unknown;
  correlationId: string;
  occurredAt: Date;
  attempts: number;
  nextAttemptAt: Date;
}

/** Parte del cliente de transacción de Prisma que necesita `appendEvent`; sirve cualquier servicio. */
export interface OutboxTransaction {
  outboxEvent: {
    create(args: { data: Omit<OutboxRow, 'attempts' | 'nextAttemptAt' | 'payload'> & { payload: object } }): Promise<unknown>;
  };
}

export interface OutboxStore {
  outboxEvent: {
    findMany(args: {
      where: { publishedAt: null; nextAttemptAt: { lte: Date } };
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }];
      take: number;
    }): Promise<OutboxRow[]>;
    updateMany(args: {
      where: { id: string; publishedAt: null; attempts?: number };
      data: { attempts?: { increment: number }; nextAttemptAt?: Date; publishedAt?: Date };
    }): Promise<{ count: number }>;
    count(args: { where: { publishedAt: null; attempts?: { gt: number } } }): Promise<number>;
  };
}

export interface NewEvent<T extends EventType> {
  type: T;
  source: ServiceName;
  aggregateId: string;
  /** Versión local del agregado; 0 cuando no aplica. */
  aggregateVersion?: number;
  correlationId: string;
  payload: EventPayload<T>;
  eventId?: string;
  occurredAt?: Date;
}

/**
 * Guarda el evento en la BD local. Debe recibir el cliente de la **misma transacción** que el cambio
 * de negocio: si algo falla, no queda ni el cambio ni el evento. Devuelve el eventId.
 */
export async function appendEvent<T extends EventType>(tx: OutboxTransaction, event: NewEvent<T>): Promise<string> {
  const occurredAt = event.occurredAt ?? new Date();
  const envelope = parseEventEnvelope({
    eventId: event.eventId ?? randomUUID(),
    type: event.type,
    version: 1,
    source: event.source,
    occurredAt: occurredAt.toISOString(),
    correlationId: event.correlationId,
    aggregateId: event.aggregateId,
    aggregateVersion: event.aggregateVersion ?? 0,
    payload: event.payload,
  });
  await tx.outboxEvent.create({
    data: {
      id: envelope.eventId,
      source: envelope.source,
      type: envelope.type,
      aggregateId: envelope.aggregateId,
      aggregateVersion: envelope.aggregateVersion,
      payload: envelope.payload,
      correlationId: envelope.correlationId,
      occurredAt,
    },
  });
  return envelope.eventId;
}

/** Registra un evento de auditoría con el mismo eventId en el sobre y en el payload. */
export function appendAuditEvent(
  tx: OutboxTransaction,
  record: Omit<AuditRecord, 'eventId' | 'occurredAt'>,
): Promise<string> {
  const eventId = randomUUID();
  const occurredAt = new Date();
  return appendEvent(tx, {
    type: 'security.audit.recorded',
    source: record.source,
    aggregateId: record.resourceId ?? eventId,
    correlationId: record.correlationId,
    eventId,
    occurredAt,
    payload: { ...record, eventId, occurredAt: occurredAt.toISOString() },
  });
}

export interface ProcessedEventTransaction {
  processedEvent: {
    createMany(args: { data: { eventId: string }[]; skipDuplicates: true }): Promise<{ count: number }>;
  };
}

/**
 * Deduplicación de consumidores: devuelve false si el evento ya se procesó. Usar dentro de la
 * transacción que persiste su efecto, para que ambos se confirmen o se reviertan juntos.
 */
export async function claimEvent(tx: ProcessedEventTransaction, eventId: string): Promise<boolean> {
  const { count } = await tx.processedEvent.createMany({ data: [{ eventId }], skipDuplicates: true });
  return count === 1;
}

const LEASE_MS = 30_000;
const MAX_BACKOFF_MS = 60_000;

/** Espera exponencial acotada. No hay límite de intentos: una evidencia pendiente nunca se descarta. */
export const backoffMs = (attempts: number): number => Math.min(MAX_BACKOFF_MS, 1_000 * 2 ** Math.max(0, attempts - 1));

export interface OutboxPublisherOptions {
  log: FastifyBaseLogger;
  metrics?: Registry;
  pollMs?: number;
  batchSize?: number;
}

export interface OutboxPublisher {
  /** Publica un lote ahora; devuelve cuántos eventos confirmó el broker. */
  flush(): Promise<number>;
  stop(): Promise<void>;
}

const toEnvelope = (row: OutboxRow): EventEnvelope =>
  parseEventEnvelope({
    eventId: row.id,
    type: row.type,
    version: 1,
    source: row.source,
    occurredAt: row.occurredAt.toISOString(),
    correlationId: row.correlationId,
    aggregateId: row.aggregateId,
    aggregateVersion: row.aggregateVersion,
    payload: row.payload,
  });

/**
 * Publica en segundo plano los eventos confirmados en la BD. La entrega es «al menos una vez»:
 * `publishedAt` se marca después de la confirmación del broker y los consumidores deduplican.
 * Cada fila se reserva con una actualización condicional, por lo que admite varias réplicas.
 */
export function startOutboxPublisher(
  store: OutboxStore,
  broker: EventPublisher,
  { log, metrics, pollMs = 1_000, batchSize = 50 }: OutboxPublisherOptions,
): OutboxPublisher {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<number> | undefined;

  if (metrics) {
    new Gauge({
      name: 'outbox_pending_events',
      help: 'Eventos del outbox sin confirmar',
      registers: [metrics],
      async collect() {
        this.set(await store.outboxEvent.count({ where: { publishedAt: null } }));
      },
    });
    new Gauge({
      name: 'outbox_retrying_events',
      help: 'Eventos del outbox sin confirmar tras al menos un intento',
      registers: [metrics],
      async collect() {
        this.set(await store.outboxEvent.count({ where: { publishedAt: null, attempts: { gt: 0 } } }));
      },
    });
  }

  async function publishRow(row: OutboxRow): Promise<boolean> {
    const claim = await store.outboxEvent.updateMany({
      where: { id: row.id, publishedAt: null, attempts: row.attempts },
      data: { attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + LEASE_MS) },
    });
    if (claim.count === 0) return false; // Otra réplica la reservó.
    try {
      await broker.publish(toEnvelope(row));
    } catch (error) {
      const attempts = row.attempts + 1;
      await store.outboxEvent.updateMany({
        where: { id: row.id, publishedAt: null },
        data: { nextAttemptAt: new Date(Date.now() + backoffMs(attempts)) },
      });
      log.warn({ eventId: row.id, type: row.type, attempts, error: safeError(error) }, 'Evento no publicado');
      return false;
    }
    await store.outboxEvent.updateMany({
      where: { id: row.id, publishedAt: null },
      data: { publishedAt: new Date() },
    });
    return true;
  }

  async function publishBatch(): Promise<number> {
    if (!broker.isConnected()) return 0; // Sin conexión no se consumen intentos.
    const rows = await store.outboxEvent.findMany({
      where: { publishedAt: null, nextAttemptAt: { lte: new Date() } },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      take: batchSize,
    });
    let published = 0;
    for (const row of rows) {
      if (stopped || !broker.isConnected()) break;
      if (await publishRow(row)) published += 1;
    }
    return published;
  }

  const flush = (): Promise<number> => (running ??= publishBatch().finally(() => (running = undefined)));

  const schedule = (delay: number): void => {
    if (stopped) return;
    timer = setTimeout(() => {
      flush().then(
        (published) => schedule(published === batchSize ? 0 : pollMs),
        (error: unknown) => {
          log.error({ error: safeError(error) }, 'No se pudo leer el outbox');
          schedule(pollMs * 5);
        },
      );
    }, delay);
  };
  schedule(0);

  return {
    flush,
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running?.catch(() => undefined);
    },
  };
}
