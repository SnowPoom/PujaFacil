import { appendEvent, type EventPublisher, startOutboxPublisher } from '@pf/server';
import type { EventEnvelope } from '@pf/contracts';
import { pino } from 'pino';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../../src/infrastructure/prisma.js';

const database = createDatabase(process.env['TEST_DATABASE_URL'] ?? '');
const log = pino({ level: 'silent' });

const auditEvent = (eventId: string) =>
  ({
    type: 'security.audit.recorded',
    source: 'commercial',
    aggregateId: 'resource-1',
    correlationId: 'correlation-1',
    eventId,
    payload: {
      eventId,
      source: 'commercial',
      action: 'TEST_EVENT',
      resourceType: 'test',
      result: 'EXITO',
      correlationId: 'correlation-1',
      occurredAt: '2026-12-29T15:00:00.000Z',
    },
  }) as const;

beforeEach(() => database.outboxEvent.deleteMany());
afterAll(() => database.$disconnect());

describe('outbox de commercial sobre PostgreSQL', () => {
  it('descarta el evento si la transacción se revierte', async () => {
    const failed = database.$transaction(async (tx) => {
      await appendEvent(tx, auditEvent(crypto.randomUUID()));
      throw new Error('falla de negocio');
    });
    await expect(failed).rejects.toThrow('falla de negocio');
    expect(await database.outboxEvent.count()).toBe(0);
  });

  it('conserva el evento con el broker caído y lo publica una sola vez al recuperarse', async () => {
    const sent: EventEnvelope[] = [];
    let connected = false;
    const broker: EventPublisher = {
      isConnected: () => connected,
      publish: async (event) => void sent.push(event),
    };
    const eventId = crypto.randomUUID();
    await database.$transaction((tx) => appendEvent(tx, auditEvent(eventId)));

    // Dos réplicas compiten por la misma fila.
    const publishers = [1, 2].map(() => startOutboxPublisher(database, broker, { log, pollMs: 60_000 }));
    await Promise.all(publishers.map((publisher) => publisher.flush()));
    expect(await database.outboxEvent.findUniqueOrThrow({ where: { id: eventId } })).toMatchObject({
      publishedAt: null,
      attempts: 0,
    });

    connected = true;
    await Promise.all(publishers.map((publisher) => publisher.flush()));
    await Promise.all(publishers.map((publisher) => publisher.stop()));
    expect(sent.map((event) => event.eventId)).toEqual([eventId]);
    const row = await database.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row.publishedAt).toBeInstanceOf(Date);
  });

  it('programa un reintento posterior cuando el broker rechaza el evento', async () => {
    const broker: EventPublisher = {
      isConnected: () => true,
      publish: () => Promise.reject(new Error('PUBLISH_REJECTED')),
    };
    const eventId = crypto.randomUUID();
    await database.$transaction((tx) => appendEvent(tx, auditEvent(eventId)));
    const publisher = startOutboxPublisher(database, broker, { log, pollMs: 60_000 });
    await publisher.flush();
    await publisher.stop();
    const row = await database.outboxEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(row).toMatchObject({ publishedAt: null, attempts: 1 });
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
  });
});
