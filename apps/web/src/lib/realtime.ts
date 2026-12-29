/** Cliente WebSocket pf.v1. Propietario: Kevin (K1). Este archivo fija solo la interfaz pactada. */

export interface RealtimeEvent {
  type:
    | 'room.joined'
    | 'room.left'
    | 'message.ack'
    | 'message.created'
    | 'presence.changed'
    | 'auction.updated'
    | 'notification.created'
    | 'error'
    | 'pong';
  payload: unknown;
}

export interface RealtimeClient {
  connect(): Promise<void>;
  join(roomId: string): Promise<void>;
  leave(roomId: string): Promise<void>;
  sendMessage(roomId: string, text: string, requestId: string): Promise<void>;
  /** Devuelve la función que cancela la suscripción. */
  subscribe(handler: (event: RealtimeEvent) => void): () => void;
  disconnect(): void;
}

const pending = async (): Promise<never> => {
  throw new Error('Canal en tiempo real pendiente (Kevin, K1)');
};

export const realtime: RealtimeClient = {
  connect: pending,
  join: pending,
  leave: pending,
  sendMessage: pending,
  subscribe: () => () => undefined,
  disconnect: () => undefined,
};
