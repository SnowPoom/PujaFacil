import { type EventEnvelope, type EventType, parseEventEnvelope, type ServiceName } from '@pf/contracts';
import { type ChannelModel, type ConfirmChannel, connect, type ConsumeMessage, type Message, type RecoveringChannelModel } from 'amqplib';
import type { FastifyBaseLogger } from 'fastify';
import type { BrokerConfig } from './config.js';
import { safeError } from './errors.js';
import { clientTlsOptions, loadTlsMaterial } from './tls.js';

/** Topología declarada en infra/rabbitmq/topology.json. Los servicios la usan, pero no pueden modificarla. */
export const EVENTS_EXCHANGE = 'pf.events.v1';
export const MAIL_EXCHANGE = 'pf.mail.v1';
export type QueueName = 'messaging.events' | 'messaging.mail' | 'audit.events' | 'audit.evidence';

const MAIL_EVENT: EventType = 'identity.mail.requested';
const CONFIRM_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_RETRIES = 8;

/** Fallo que no mejora al reintentar (contrato inválido, firma rota): el mensaje va directo a la DLQ. */
export class PermanentEventError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'PermanentEventError';
  }
}

/** Debe persistir su efecto antes de resolver: el ACK se envía después. */
export type EventHandler = (event: EventEnvelope) => Promise<void>;

export interface EventPublisher {
  isConnected(): boolean;
  publish(event: EventEnvelope): Promise<void>;
}

export interface ConsumeOptions {
  /** Reintentos antes de la DLQ. Cada uno espera el TTL de la cola `<cola>.retry`. */
  maxRetries?: number;
  prefetch?: number;
}

interface Subscription {
  queue: QueueName;
  handler: EventHandler;
  options: Required<ConsumeOptions>;
}

const userOf = (service: ServiceName) => `pf_${service}`;

function parseMessage(message: ConsumeMessage): EventEnvelope {
  let event: EventEnvelope;
  try {
    event = parseEventEnvelope(JSON.parse(message.content.toString('utf8')));
  } catch {
    throw new PermanentEventError('INVALID_ENVELOPE');
  }
  // RabbitMQ garantiza que user_id es el usuario autenticado: no basta con lo que declare el sobre.
  if (message.properties.userId !== userOf(event.source)) throw new PermanentEventError('SOURCE_MISMATCH');
  return event;
}

/** Veces que la cola ya rechazó este mensaje, según la cabecera que mantiene el broker. */
function retriesOf(message: ConsumeMessage, queue: QueueName): number {
  const deaths = message.properties.headers?.['x-death'];
  if (!Array.isArray(deaths)) return 0;
  const entry = deaths.find((death) => death.queue === queue && death.reason === 'rejected');
  return Number(entry?.count ?? 0);
}

/** Conexión AMQPS con reconexión automática, confirmación de publicación y consumo con reintentos acotados. */
export class Broker implements EventPublisher {
  private connection: RecoveringChannelModel | undefined;
  private publisher: ConfirmChannel | undefined;
  private log: FastifyBaseLogger | undefined;
  private readonly subscriptions: Subscription[] = [];
  private readonly returned = new Set<string>();

  constructor(private readonly config: BrokerConfig) {}

  /** Inicia la conexión sin bloquear el arranque: si el broker no está, los eventos esperan en el outbox. */
  async start(log: FastifyBaseLogger): Promise<void> {
    this.log = log;
    const tls = this.config.tlsDirectory ? clientTlsOptions(loadTlsMaterial(this.config.tlsDirectory)) : {};
    const connection = await connect(this.config.url, {
      ...tls,
      recovery: {
        initialDelay: 500,
        maxDelay: 15_000,
        waitForConnect: false,
        setup: async (model: ChannelModel) => {
          const channel = await model.createConfirmChannel();
          this.watch(channel);
          channel.on('return', (message: Message) => this.returned.add(String(message.properties.messageId)));
          for (const subscription of this.subscriptions) await this.subscribe(model, subscription);
          this.publisher = channel;
        },
      },
    });
    connection.on('connect', () => log.info('Broker conectado'));
    connection.on('disconnect', () => {
      this.publisher = undefined;
      log.warn('Broker desconectado; se reintentará');
    });
    connection.on('connect-failed', (error) => log.warn({ error: safeError(error) }, 'Broker no disponible'));
    connection.on('error', (error) => log.warn({ error: safeError(error) }, 'Error de conexión con el broker'));
    this.connection = connection;
  }

  isConnected(): boolean {
    return this.publisher !== undefined;
  }

  /** Resuelve solo cuando el broker confirma que guardó el evento en al menos una cola. */
  async publish(event: EventEnvelope): Promise<void> {
    const channel = this.publisher;
    if (!channel) throw new Error('BROKER_UNAVAILABLE');
    const isMail = event.type === MAIL_EVENT;

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CONFIRM_TIMEOUT')), CONFIRM_TIMEOUT_MS);
      channel.publish(
        isMail ? MAIL_EXCHANGE : EVENTS_EXCHANGE,
        event.type,
        Buffer.from(JSON.stringify(event)),
        {
          mandatory: true,
          persistent: true,
          contentType: 'application/json',
          messageId: event.eventId,
          type: event.type,
          userId: this.config.username,
        },
        (error: unknown) => {
          clearTimeout(timer);
          // El broker devuelve el mensaje antes de confirmarlo si ninguna cola lo recibe.
          const unroutable = this.returned.delete(event.eventId);
          if (error) reject(new Error('PUBLISH_REJECTED'));
          else if (unroutable) reject(new Error('UNROUTABLE_EVENT'));
          else resolve();
        },
      );
    });
  }

  /** Registra un consumidor. Llamar antes de `start`; se vuelve a suscribir tras cada reconexión. */
  consume(queue: QueueName, handler: EventHandler, options: ConsumeOptions = {}): void {
    this.subscriptions.push({
      queue,
      handler,
      options: { maxRetries: options.maxRetries ?? DEFAULT_MAX_RETRIES, prefetch: options.prefetch ?? 10 },
    });
  }

  async close(): Promise<void> {
    this.publisher = undefined;
    await this.connection?.close();
  }

  private watch(channel: ConfirmChannel): void {
    channel.on('error', (error) => this.log?.error({ error: safeError(error) }, 'Error de canal AMQP'));
    channel.on('close', () => {
      if (this.publisher === channel) this.publisher = undefined;
    });
  }

  private async subscribe(
    model: ChannelModel,
    { queue, handler, options }: Subscription,
  ): Promise<void> {
    const channel = await model.createConfirmChannel();
    this.watch(channel);
    await channel.prefetch(options.prefetch);
    await channel.consume(queue, (message) => {
      if (!message) return;
      this.handle(channel, queue, message, handler, options.maxRetries).catch((error: unknown) => {
        // El canal se cerró antes del ACK: el broker entregará de nuevo y la deduplicación lo absorbe.
        this.log?.warn({ queue, error: safeError(error) }, 'Entrega sin confirmar');
      });
    });
  }

  private async handle(
    channel: ConfirmChannel,
    queue: QueueName,
    message: ConsumeMessage,
    handler: EventHandler,
    maxRetries: number,
  ): Promise<void> {
    try {
      await handler(parseMessage(message));
      channel.ack(message);
    } catch (error) {
      const retries = retriesOf(message, queue);
      const permanent = error instanceof PermanentEventError;
      // Nunca se registra el contenido del mensaje.
      const context = { queue, messageId: message.properties.messageId, retries, error: safeError(error) };
      if (!permanent && retries < maxRetries) {
        this.log?.warn(context, 'Evento aplazado para reintento');
        channel.nack(message, false, false);
        return;
      }
      this.log?.error({ ...context, code: permanent ? error.code : 'RETRIES_EXHAUSTED' }, 'Evento enviado a DLQ');
      await this.deadLetter(channel, queue, message, permanent ? error.code : 'RETRIES_EXHAUSTED');
      channel.ack(message);
    }
  }

  private async deadLetter(
    channel: ConfirmChannel,
    queue: QueueName,
    message: ConsumeMessage,
    reason: string,
  ): Promise<void> {
    const [service] = queue.split('.');
    await new Promise<void>((resolve, reject) => {
      channel.publish(
        `pf.dlx.${service}`,
        `${queue}.dlq`,
        message.content,
        {
          persistent: true,
          contentType: 'application/json',
          messageId: message.properties.messageId,
          headers: { 'x-pf-reason': reason, 'x-pf-publisher': message.properties.userId ?? 'unknown' },
        },
        (error: unknown) => (error ? reject(new Error('DEAD_LETTER_REJECTED')) : resolve()),
      );
    });
  }
}

export const createBroker = (config: BrokerConfig | null): Broker | null => (config ? new Broker(config) : null);
