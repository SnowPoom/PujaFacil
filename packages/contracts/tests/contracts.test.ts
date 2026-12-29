import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DEMO_USERS } from '../src/demo-fixtures.js';
import { auditRecordSchema, idSchema, moneySchema, pageQuerySchema, parseEventEnvelope } from '../src/index.js';

const envelope = () => ({
  eventId: randomUUID(),
  type: 'commercial.auction.changed',
  version: 1,
  source: 'commercial',
  occurredAt: '2026-12-29T15:00:00.000Z',
  correlationId: 'req-1',
  aggregateId: 'cseed20260000000000000001',
  aggregateVersion: 3,
  payload: { auctionId: 'cseed20260000000000000001', status: 'ACTIVA', version: 3, recipients: [] },
});

describe('contrato común', () => {
  it('acepta UUID y CUID como identificadores opacos', () => {
    expect(idSchema.safeParse(randomUUID()).success).toBe(true);
    expect(idSchema.safeParse('cseed20260000000000000001').success).toBe(true);
    expect(idSchema.safeParse('').success).toBe(false);
  });

  it.each(['0.00', '1850.50', '9999999999.99'])('acepta el importe %s', (value) => {
    expect(moneySchema.safeParse(value).success).toBe(true);
  });

  it.each(['1850', '1850.5', '-1.00', '01.00', '10000000000.00', '1e3'])('rechaza el importe %s', (value) => {
    expect(moneySchema.safeParse(value).success).toBe(false);
  });

  it('aplica paginación por defecto y limita pageSize a 100', () => {
    expect(pageQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(pageQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });
});

describe('sobre de eventos', () => {
  it('valida el sobre y el payload del tipo', () => {
    expect(parseEventEnvelope(envelope()).type).toBe('commercial.auction.changed');
  });

  it('rechaza tipos desconocidos, versiones ajenas y campos sobrantes', () => {
    expect(() => parseEventEnvelope({ ...envelope(), type: 'commercial.unknown' })).toThrow();
    expect(() => parseEventEnvelope({ ...envelope(), version: 2 })).toThrow();
    expect(() => parseEventEnvelope({ ...envelope(), extra: true })).toThrow();
  });

  it('rechaza un payload que no corresponde al tipo', () => {
    expect(() => parseEventEnvelope({ ...envelope(), payload: { auctionId: 'a' } })).toThrow();
  });

  it('no admite campos ajenos a la lista permitida de auditoría', () => {
    const record = {
      eventId: randomUUID(),
      source: 'identity',
      action: 'LOGIN_FAILED',
      resourceType: 'account',
      result: 'DENEGADO',
      correlationId: 'req-1',
      occurredAt: '2026-12-29T15:00:00.000Z',
    };
    expect(auditRecordSchema.safeParse(record).success).toBe(true);
    expect(auditRecordSchema.safeParse({ ...record, email: 'persona@example.test' }).success).toBe(false);
    expect(auditRecordSchema.safeParse({ ...record, detail: { nested: { a: 1 } } }).success).toBe(false);
  });
});

describe('fixture común', () => {
  it('no repite claves ni identificadores y no contiene datos personales', () => {
    expect(new Set(DEMO_USERS.map((user) => user.id)).size).toBe(DEMO_USERS.length);
    expect(new Set(DEMO_USERS.map((user) => user.key)).size).toBe(DEMO_USERS.length);
    for (const user of DEMO_USERS) expect(Object.keys(user).sort()).toEqual(['id', 'key', 'roles', 'status']);
  });
});
