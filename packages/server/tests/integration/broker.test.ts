import { randomUUID } from 'node:crypto';
import { type EventEnvelope, parseEventEnvelope } from '@pf/contracts';
import { connect } from 'amqplib';
import { pino } from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Broker, PermanentEventError } from '../../src/index.js';

const URL_BASE = '127.0.0.1:55672/pujafacil';
const log = pino({ level: 'silent' });
const brokers: Broker[] = [];

const createBroker = (service: string) => {
  const username = `pf_${service}`;
  const broker = new Broker({ url: `amqp://${username}:test@${URL_BASE}`, username, tlsDirectory: null });
  brokers.push(broker);
  return broker;
};
const start = async (broker: Broker) => {
  await broker.start(log);
  await vi.waitFor(() => expect(broker.isConnected()).toBe(true), { timeout: 10_000 });
  return broker;
};

const auditEvent = (overrides: Partial<EventEnvelope> = {}): EventEnvelope => {
  const eventId = randomUUID();
  return parseEventEnvelope({
    eventId,
    type: 'security.audit.recorded',
    version: 1,
    source: 'identity',
    occurredAt: '2026-12-29T15:00:00.000Z',
    correlationId: 'correlation-1',
    aggregateId: 'account-1',
    aggregateVersion: 0,
    payload: {
      eventId,
      source: 'identity',
      action: 'LOGIN_FAILED',
      resourceType: 'account',
      result: 'DENEGADO',
      correlationId: 'correlation-1',
      occurredAt: '2026-12-29T15:00:00.000Z',
    },
    ...overrides,
  });
};

afterEach(async () => {
  await Promise.all(brokers.splice(0).map((broker) => broker.close()));
});

describe('broker con la topología real', () => {
  it('entrega un evento confirmado al consumidor previsto', async () => {
    const received: string[] = [];
    const audit = createBroker('audit');
    audit.consume('audit.events', async (event) => void received.push(event.eventId));
    await start(audit);
    const event = auditEvent();
    await (await start(createBroker('identity'))).publish(event);
    await vi.waitFor(() => expect(received).toContain(event.eventId), { timeout: 5_000 });
  });

  it('reintenta tras un fallo temporal sin perder el evento', async () => {
    const event = auditEvent();
    let attempts = 0;
    const audit = createBroker('audit');
    audit.consume('audit.events', async (received) => {
      if (received.eventId !== event.eventId) return;
      attempts += 1;
      if (attempts === 1) throw new Error('BD no disponible');
    });
    await start(audit);
    await (await start(createBroker('identity'))).publish(event);
    await vi.waitFor(() => expect(attempts).toBe(2), { timeout: 20_000, interval: 250 });
  });

  it('envía a la DLQ un fallo permanente sin reintentarlo', async () => {
    const event = auditEvent();
    const handler = vi.fn(async (received: EventEnvelope) => {
      if (received.eventId === event.eventId) throw new PermanentEventError('INVALID_SIGNATURE');
    });
    const dlqMessages = () => queueDepth('audit.events.dlq');
    const before = await dlqMessages();
    const audit = createBroker('audit');
    audit.consume('audit.events', handler);
    await start(audit);
    await (await start(createBroker('identity'))).publish(event);
    await vi.waitFor(async () => expect(await dlqMessages()).toBe(before + 1), { timeout: 8_000, interval: 250 });
    expect(handler.mock.calls.filter(([received]) => received.eventId === event.eventId)).toHaveLength(1);
  });

  it('impide que un servicio publique eventos de otro', async () => {
    const messaging = await start(createBroker('messaging'));
    const forged = auditEvent({
      type: 'commercial.article.reviewed',
      source: 'commercial',
      payload: { userId: 'u', articleId: 'a', status: 'APROBADO' },
    });
    await expect(messaging.publish(forged)).rejects.toThrow('PUBLISH_REJECTED');
  });

  it('impide leer una cola ajena o suplantar el usuario publicador', async () => {
    const connection = await connect(`amqp://pf_identity:test@${URL_BASE}`);
    connection.on('error', () => undefined);
    const reader = await connection.createChannel();
    reader.on('error', () => undefined);
    await expect(reader.consume('messaging.mail', () => undefined)).rejects.toThrow(/ACCESS_REFUSED/);

    const channel = await connection.createConfirmChannel();
    channel.on('error', () => undefined);
    const event = auditEvent();
    channel.publish('pf.events.v1', event.type, Buffer.from(JSON.stringify(event)), { userId: 'pf_commercial' });
    await expect(channel.waitForConfirms()).rejects.toThrow();
    await connection.close().catch(() => undefined);
  });
});

/** Ningún servicio puede leer las DLQ, por lo que la prueba consulta su tamaño desde el contenedor. */
async function queueDepth(queue: string): Promise<number> {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const { stdout } = await promisify(execFile)('docker', [
    ...['compose', '-p', 'pujafacil-2b-test', 'exec', '-T', 'broker-test'],
    ...['rabbitmqctl', '-q', '--no-table-headers', '-p', 'pujafacil', 'list_queues', 'name', 'messages'],
  ]);
  const line = stdout.split('\n').find((candidate) => candidate.split(/\s+/)[0] === queue);
  return Number(line?.split(/\s+/)[1] ?? Number.NaN);
}
