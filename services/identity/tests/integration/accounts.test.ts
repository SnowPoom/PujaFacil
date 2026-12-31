import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DEMO_USERS } from '@pf/contracts/demo-fixtures';
import { loadServiceConfig } from '@pf/server';
import type { FileUpload } from '@pf/server/security/files';
import { API_AUDIENCE, IDENTITY_ISSUER } from '@pf/server/security/jwt';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { demoIdentityDocument } from '../../prisma/demo-document.js';
import { seed } from '../../prisma/seed.js';
import { buildApp } from '../../src/app.js';
import { createDatabase } from '../../src/infrastructure/prisma.js';
import { identityAccountsConfig } from '../../src/modules/accounts/config.js';
import { verifyPassword } from '../../src/modules/crypto/password.js';
import { reconcileIdentityDocuments } from '../../src/modules/documents/reconcile.js';
import { documentContext, documentHash } from '../../src/modules/documents/service.js';

const databaseUrl = process.env['TEST_DATABASE_URL'] ?? '';
const database = createDatabase(databaseUrl);
const origin = 'https://localhost';
const terms = '2026-12-30';
const password = 'Ventanas de cobre bajo la luna 🐋';
const png: FileUpload = {
  filename: 'imagen-sintetica.png', mimeType: 'image/png',
  bytes: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWNQdk1Xdk1ngFAAFaIDPSVXHkcAAAAASUVORK5CYII=', 'base64'),
};
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const kid = 'fixture-public-key';
const config = loadServiceConfig('identity', {
  NODE_ENV: 'test', LOG_LEVEL: 'silent', IDENTITY_DATABASE_URL: databaseUrl, PUBLIC_ORIGIN: origin,
});
let app: FastifyInstance;
let workspace: string;
let env: NodeJS.ProcessEnv;

function fields(overrides: Record<string, string> = {}) {
  return {
    nombreCompleto: 'Persona ficticia de prueba',
    email: 'c1-' + randomUUID() + '@pujafacil.test',
    password, cedula: '9000000001', telefono: '+593 000000000', direccion: 'Domicilio ficticio',
    roles: '["COMPRADOR","VENDEDOR"]', acceptTerms: 'true', termsVersion: terms, ...overrides,
  };
}

function multipart(values: Record<string, string>, document?: FileUpload) {
  const boundary = 'pf-fixture-' + randomUUID();
  const sections: Buffer[] = Object.entries(values).map(([key, value]) =>
    Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="' + key + '"\r\n\r\n' + value + '\r\n'),
  );
  if (document) {
    sections.push(
      Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="identidad"; filename="' + document.filename +
        '"\r\nContent-Type: ' + document.mimeType + '\r\n\r\n'),
      document.bytes,
      Buffer.from('\r\n'),
    );
  }
  sections.push(Buffer.from('--' + boundary + '--\r\n'));
  return { headers: { origin, 'content-type': 'multipart/form-data; boundary=' + boundary }, payload: Buffer.concat(sections) };
}

function register(values: Record<string, string>, document?: FileUpload, target = app) {
  return target.inject({ method: 'POST', url: '/api/identity/auth/register', ...multipart(values, document) });
}

async function sessionFor(userId: string): Promise<{ sid: string; authorization: string }> {
  const user = await database.user.findUniqueOrThrow({ where: { id: userId }, include: { roles: true } });
  const { id: sid } = await database.refreshSession.create({
    data: { userId, tokenHash: randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + 600_000) },
  });
  const iat = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid })).toString('base64url');
  const claims = Buffer.from(JSON.stringify({
    sub: user.id, sid, authVersion: user.authVersion, roles: user.roles.map(({ role }) => role), amr: ['pwd'],
    iss: IDENTITY_ISSUER, aud: API_AUDIENCE, iat, exp: iat + 180,
  })).toString('base64url');
  const signed = header + '.' + claims;
  return { sid, authorization: 'Bearer ' + signed + '.' + sign('RSA-SHA256', Buffer.from(signed), privateKey).toString('base64url') };
}

beforeAll(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'pf-c1-'));
  env = {
    IDENTITY_TERMS_VERSION: terms,
    IDENTITY_KEYRING_FILE: join(workspace, 'ring.json'),
    IDENTITY_EMAIL_LOOKUP_KEY_FILE: join(workspace, 'lookup.txt'),
    IDENTITY_ACCESS_JWKS_FILE: join(workspace, 'jwks.json'),
    IDENTITY_DOCUMENT_DIRECTORY: join(workspace, 'private'),
  };
  await Promise.all([
    writeFile(env.IDENTITY_KEYRING_FILE ?? '', JSON.stringify({ activeKeyId: 'test', keys: { test: randomBytes(32).toString('hex') } })),
    writeFile(env.IDENTITY_EMAIL_LOOKUP_KEY_FILE ?? '', randomBytes(32).toString('hex')),
    writeFile(env.IDENTITY_ACCESS_JWKS_FILE ?? '', JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256' }] })),
  ]);
  app = await buildApp({ config, database, broker: null, environment: env });
});

afterAll(async () => {
  await app?.close();
  if (!workspace) return;
  const absolute = resolve(workspace);
  if (dirname(absolute) === resolve(tmpdir()) && basename(absolute).startsWith('pf-c1-')) {
    await rm(absolute, { recursive: true, force: true });
  }
});

describe('cuentas y documentos de Identity con PostgreSQL', () => {
  it('exige claves, JWKS y almacenamiento disponible incluso con PostgreSQL listo', async () => {
    expect((await app.inject('/ready')).statusCode).toBe(200);
    const unreadable = join(workspace, 'montaje-ausente');
    const notReady = await buildApp({
      config, database: createDatabase(databaseUrl), broker: null,
      environment: { ...env, IDENTITY_EMAIL_LOOKUP_KEY_FILE: unreadable, IDENTITY_ACCESS_JWKS_FILE: unreadable },
    });
    try {
      const response = await notReady.inject('/ready');
      expect(response.statusCode).toBe(503);
      expect(response.json().error.message).toContain('identityKeys');
      expect(response.json().error.message).toContain('identityJwks');
      expect(response.body).not.toContain(unreadable);
    } finally {
      await notReady.close();
    }
  });

  it('registra PNG y PDF con datos cifrados, sales distintas y evidencia transaccional', async () => {
    const inputs = [fields(), fields({ cedula: '9000000002', roles: '["COMPRADOR"]' })];
    const responses = await Promise.all(inputs.map((value, index) => register(value, index === 0 ? png : demoIdentityDocument())));
    expect(responses.map(({ statusCode }) => statusCode)).toEqual([201, 201]);
    const encryption = identityAccountsConfig(env).encryption();
    const cases = await Promise.all(inputs.map(async (value, index) => {
      const data = responses[index]?.json().data;
      const user = await database.user.findUniqueOrThrow({ where: { id: data.id }, include: { documents: true, roles: true } });
      const file = user.documents[0];
      if (!file || !user.passwordHash) throw new Error('Faltan los datos persistidos.');
      expect(data).toEqual({ id: user.id, status: 'PENDIENTE' });
      expect(user).toMatchObject({ status: 'PENDIENTE', emailVerifiedAt: null, termsVersion: terms });
      expect(user.roles.map(({ role }) => role).sort()).toEqual(index === 0 ? ['COMPRADOR', 'VENDEDOR'] : ['COMPRADOR']);
      expect(user.emailLookup).toBe(encryption.emailLookup(value.email));
      expect(file).toMatchObject({ status: 'CUARENTENA', version: 1, mimeType: index === 0 ? 'image/png' : 'application/pdf' });
      const stored = await readFile(join(env.IDENTITY_DOCUMENT_DIRECTORY ?? '', file.storageKey), 'utf8');
      const bytes = encryption.decrypt(stored, documentContext(user.id, file.id, file.version));
      expect(documentHash(bytes)).toBe(file.hash);
      expect(encryption.decrypt(user.cedulaEncrypted, [user.id, 'cedula']).toString()).toBe(value.cedula);
      const events = await database.outboxEvent.findMany({ where: { correlationId: responses[index]?.headers['x-request-id'] as string } });
      expect(events).toHaveLength(3);
      expect(events).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: 'identity.account.changed' }),
        expect.objectContaining({ type: 'security.audit.recorded', payload: expect.objectContaining({ action: 'ACCOUNT_REGISTERED' }) }),
        expect.objectContaining({ type: 'security.audit.recorded', payload: expect.objectContaining({
          action: 'FILE_UPLOADED', resourceType: 'IdentityDocument', resourceId: file.id, result: 'EXITO',
        }) }),
      ]));
      const persisted = JSON.stringify({ user, events, stored });
      for (const secret of [value.email, value.password, value.cedula, value.telefono, value.direccion, value.nombreCompleto, png.filename]) {
        expect(persisted).not.toContain(secret);
      }
      await expect(verifyPassword(value.password, user.passwordHash)).resolves.toBe(true);
      return user.passwordHash.split(':')[1];
    }));
    expect(cases[0]).not.toBe(cases[1]);
  });

  it('rechaza términos ausentes o desactualizados, roles privilegiados y registros sin documento', async () => {
    for (const values of [
      fields({ acceptTerms: 'false' }), fields({ termsVersion: 'anterior' }), fields({ roles: '["ADMIN_SUBASTAS"]' }),
      fields({ roles: '["COMPRADOR","COMPRADOR"]' }),
      fields({ roles: '["VENDEDOR","AUDITOR"]' }), fields({ roles: '["VERIFICADOR","ADMIN_SUBASTAS"]' }),
    ]) {
      expect((await register(values, png)).statusCode).toBe(400);
    }
    expect((await register(fields())).statusCode).toBe(400);
    expect((await register(fields(), { ...png, bytes: Buffer.from('no es una imagen') })).statusCode).toBe(400);
    expect((await register(fields(), { ...png, filename: '../documento.png' })).statusCode).toBe(400);
  });

  it('audita el rechazo de contenido y el límite multipart sin persistir cuenta ni archivo', async () => {
    const before = await readdir(env.IDENTITY_DOCUMENT_DIRECTORY ?? '');
    const encryption = identityAccountsConfig(env).encryption();
    for (const [bytes, statusCode, reasonCode] of [
      [Buffer.from('contenido ficticio no válido'), 400, 'INVALID_FILE'],
      [Buffer.alloc(20 * 1024 * 1024 + 1), 413, 'PAYLOAD_TOO_LARGE'],
    ] as const) {
      const input = fields();
      const response = await register(input, { ...png, bytes });
      expect(response.statusCode).toBe(statusCode);
      expect(await database.user.count({ where: { emailLookup: encryption.emailLookup(input.email) } })).toBe(0);
      const events = await database.outboxEvent.findMany({ where: { correlationId: response.headers['x-request-id'] as string } });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        type: 'security.audit.recorded',
        payload: { action: 'FILE_REJECTED', resourceType: 'IdentityDocument', result: 'DENEGADO', reasonCode },
      });
      expect(JSON.stringify(events)).not.toContain(input.email);
      expect(JSON.stringify(events)).not.toContain(png.filename);
    }
    expect((await readdir(env.IDENTITY_DOCUMENT_DIRECTORY ?? '')).sort()).toEqual(before.sort());
  });

  it('compensa un conflicto de BD y conserva un único registro y archivo al reintentar', async () => {
    const input = fields();
    const before = (await readdir(env.IDENTITY_DOCUMENT_DIRECTORY ?? '')).length;
    expect((await register(input, png)).statusCode).toBe(201);
    const retries = await Promise.all([register(input, png), register({ ...input, email: input.email.toUpperCase() }, png)]);
    expect(retries.map(({ statusCode }) => statusCode)).toEqual([409, 409]);
    const emailLookup = identityAccountsConfig(env).encryption().emailLookup(input.email);
    const user = await database.user.findUniqueOrThrow({ where: { emailLookup }, include: { documents: true } });
    expect(user.documents).toHaveLength(1);
    expect((await readdir(env.IDENTITY_DOCUMENT_DIRECTORY ?? '')).length).toBe(before + 1);
  });

  it('revierte el alta y limpia el archivo si el outbox no puede confirmar la auditoría', async () => {
    const before = (await readdir(env.IDENTITY_DOCUMENT_DIRECTORY ?? '')).sort();
    const uploadInput = fields();
    const rejectionInput = fields();
    await database.$executeRaw`ALTER TABLE "OutboxEvent"
      ADD CONSTRAINT "test_no_file_audit" CHECK ("payload"->>'action' NOT IN ('FILE_UPLOADED', 'FILE_REJECTED')) NOT VALID`;
    try {
      const failedUpload = await register(uploadInput, png);
      expect(failedUpload.statusCode).toBe(503);
      expect(failedUpload.json().error.code).toBe('REGISTRATION_UNAVAILABLE');
      const failedRejection = await register(rejectionInput, { ...png, bytes: Buffer.from('documento ficticio inválido') });
      expect(failedRejection.statusCode).toBe(503);
      expect(failedRejection.json().error.code).toBe('AUDIT_UNAVAILABLE');
      const encryption = identityAccountsConfig(env).encryption();
      expect(await database.user.count({
        where: { emailLookup: { in: [uploadInput, rejectionInput].map((input) => encryption.emailLookup(input.email)) } },
      })).toBe(0);
      expect(await database.outboxEvent.count({ where: { correlationId: {
        in: [failedUpload, failedRejection].map((response) => response.headers['x-request-id'] as string),
      } } })).toBe(0);
      expect((await readdir(env.IDENTITY_DOCUMENT_DIRECTORY ?? '')).sort()).toEqual(before);
    } finally {
      await database.$executeRaw`ALTER TABLE "OutboxEvent" DROP CONSTRAINT "test_no_file_audit"`;
    }
  });

  it('no persiste usuarios ni eventos si el almacenamiento falla y admite el reintento', async () => {
    const blockedPath = join(workspace, 'archivo-en-lugar-de-directorio');
    await writeFile(blockedPath, 'fixture');
    const target = await buildApp({
      config, database: createDatabase(databaseUrl), broker: null,
      environment: { ...env, IDENTITY_DOCUMENT_DIRECTORY: blockedPath },
    });
    const input = fields();
    try {
      const readiness = await target.inject('/ready');
      expect(readiness.statusCode).toBe(503);
      expect(readiness.json().error.message).toContain('identityDocuments');
      const failed = await register(input, png, target);
      expect(failed.statusCode).toBe(503);
      const emailLookup = identityAccountsConfig(env).encryption().emailLookup(input.email);
      expect(await database.user.count({ where: { emailLookup } })).toBe(0);
      expect(await database.outboxEvent.count({ where: { correlationId: failed.headers['x-request-id'] as string } })).toBe(0);
      expect((await register(input, png)).statusCode).toBe(201);
    } finally {
      await target.close();
    }
  });

  it('aplica el resultado del escáner local y rechaza un documento identificado como no apto', async () => {
    const socketPath = process.platform === 'win32' ? '\\\\.\\pipe\\pf-c1-' + randomUUID() : join(workspace, 'scan.sock');
    const command = Buffer.from('zINSTREAM\0');
    let verdict = (_bytes: Buffer) => 'stream: OK\0';
    const scanner = createServer((socket) => {
      let packet = Buffer.alloc(0);
      socket.on('data', (chunk: Buffer) => {
        packet = Buffer.concat([packet, chunk]);
        if (packet.length < command.length + 4) return;
        const length = packet.readUInt32BE(command.length);
        const end = command.length + 4 + length;
        if (packet.length < end + 4) return;
        const valid = packet.subarray(0, command.length).equals(command) && packet.readUInt32BE(end) === 0;
        socket.end(valid ? verdict(packet.subarray(command.length + 4, end)) : 'stream: framing ERROR\0');
      });
    });
    await new Promise<void>((done, fail) => scanner.once('error', fail).listen(socketPath, done));
    const target = await buildApp({
      config, database: createDatabase(databaseUrl), broker: null,
      environment: { ...env, IDENTITY_CLAMAV_SOCKET: socketPath },
    });
    try {
      const accepted = await register(fields(), png, target);
      expect(accepted.statusCode).toBe(201);
      const document = await database.identityDocument.findFirstOrThrow({ where: { userId: accepted.json().data.id } });
      expect(document.status).toBe('DISPONIBLE');
      verdict = () => 'stream: Fixture FOUND\0';
      const rejected = fields();
      const before = (await readdir(env.IDENTITY_DOCUMENT_DIRECTORY ?? '')).length;
      const response = await register(rejected, png, target);
      expect(response.statusCode).toBe(400);
      const events = await database.outboxEvent.findMany({ where: { correlationId: response.headers['x-request-id'] as string } });
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ type: 'security.audit.recorded', payload: {
        action: 'FILE_REJECTED', result: 'DENEGADO', reasonCode: 'MALWARE_DETECTED',
      } });
      expect((await readdir(env.IDENTITY_DOCUMENT_DIRECTORY ?? '')).length).toBe(before);
      const lookup = identityAccountsConfig(env).encryption().emailLookup(rejected.email);
      expect(await database.user.count({ where: { emailLookup: lookup } })).toBe(0);

      const delayedPng = await register(fields(), png);
      const delayedPdf = await register(fields(), demoIdentityDocument());
      expect([delayedPng.statusCode, delayedPdf.statusCode]).toEqual([201, 201]);
      verdict = (bytes) => bytes.subarray(0, 5).toString() === '%PDF-' ? 'stream: Fixture FOUND\0' : 'stream: OK\0';
      const scannerConfig = identityAccountsConfig({ ...env, IDENTITY_CLAMAV_SOCKET: socketPath });
      await reconcileIdentityDocuments(database, scannerConfig);
      await reconcileIdentityDocuments(database, scannerConfig);
      for (const [pending, status, actions] of [
        [delayedPng, 'DISPONIBLE', ['FILE_UPLOADED']],
        [delayedPdf, 'RECHAZADO', ['FILE_REJECTED', 'FILE_UPLOADED']],
      ] as const) {
        const file = await database.identityDocument.findFirstOrThrow({ where: { userId: pending.json().data.id } });
        expect(file.status).toBe(status);
        const outbox = await database.outboxEvent.findMany({ where: { aggregateId: file.id, type: 'security.audit.recorded' } });
        expect(outbox).toHaveLength(actions.length);
        for (const action of actions) {
          expect(outbox.map((event) => event.payload)).toContainEqual(expect.objectContaining({ action }));
        }
      }
    } finally {
      await target.close();
      await new Promise<void>((done) => scanner.close(() => done()));
    }
  });

  it('limita el perfil al titular, protege el contacto verificado y versiona el documento', async () => {
    const input = fields();
    const created = await register(input, png);
    expect(created.statusCode).toBe(201);
    const id = created.json().data.id as string;
    const session = await sessionFor(id);
    const headers = { authorization: session.authorization, origin };
    const url = '/api/identity/me';
    expect((await app.inject({ url })).statusCode).toBe(401);
    const profile = await app.inject({ url, headers });
    expect(profile.statusCode).toBe(200);
    expect(profile.headers['cache-control']).toBe('private, no-store');
    expect(profile.json().data).toEqual({
      id, nombreCompleto: input.nombreCompleto, email: input.email, direccion: input.direccion,
      telefono: input.telefono, status: 'PENDIENTE', roles: ['COMPRADOR', 'VENDEDOR'],
    });
    expect((await app.inject({ url, method: 'PATCH', headers, payload: { userId: 'other', telefono: input.telefono } })).statusCode).toBe(400);
    const saved = await app.inject({ url, method: 'PATCH', headers, payload: { direccion: 'Segunda dirección ficticia' } });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().data.direccion).toBe('Segunda dirección ficticia');
    await database.user.update({ where: { id }, data: { emailVerifiedAt: new Date(), status: 'ACTIVA' } });
    const confirmation = await app.inject({ url, method: 'PATCH', headers, payload: { direccion: 'Tercera dirección ficticia' } });
    expect(confirmation.statusCode).toBe(409);
    expect(confirmation.json().error.code).toBe('CONTACT_CONFIRMATION_REQUIRED');

    const replacement = multipart({}, demoIdentityDocument());
    const rejected = multipart({}, { ...png, bytes: Buffer.from('documento inválido') });
    const rejection = await app.inject({
      url, method: 'PATCH', payload: rejected.payload, headers: { ...rejected.headers, authorization: session.authorization },
    });
    expect(rejection.statusCode).toBe(400);
    const rejectedEvents = await database.outboxEvent.findMany({ where: { correlationId: rejection.headers['x-request-id'] as string } });
    expect(rejectedEvents).toHaveLength(1);
    expect(rejectedEvents[0]?.payload).toMatchObject({ actorId: id, action: 'FILE_REJECTED', reasonCode: 'INVALID_FILE' });
    expect(await database.identityDocument.count({ where: { userId: id } })).toBe(1);

    const updated = await app.inject({
      url, method: 'PATCH', payload: replacement.payload, headers: { ...replacement.headers, authorization: session.authorization },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().data.status).toBe('PENDIENTE');
    expect(await database.identityDocument.findMany({ where: { userId: id }, orderBy: { version: 'asc' }, select: { version: true } }))
      .toEqual([{ version: 1 }, { version: 2 }]);
    const version = await database.identityDocument.findFirstOrThrow({ where: { userId: id, version: 2 } });
    const audit = await database.outboxEvent.findMany({ where: { aggregateId: version.id, type: 'security.audit.recorded' } });
    expect(audit.map((event) => event.payload)).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'IDENTITY_DOCUMENT_REPLACED' }),
      expect.objectContaining({ action: 'FILE_UPLOADED', actorId: id, resourceId: version.id }),
    ]));
    expect(audit).toHaveLength(2);
    expect(await database.refreshSession.findUniqueOrThrow({ where: { id: session.sid } })).toMatchObject({ revokedAt: expect.any(Date) });
    expect((await app.inject({ url, headers })).statusCode).toBe(401);
  });

  it('reconcilia archivos huérfanos y documentos sin sus bytes', async () => {
    const account = await register(fields(), png);
    expect(account.statusCode).toBe(201);
    const document = await database.identityDocument.findFirstOrThrow({ where: { userId: account.json().data.id } });
    const accounts = identityAccountsConfig(env);
    await accounts.storage.remove(document.storageKey);
    const orphan = randomUUID();
    await mkdir(env.IDENTITY_DOCUMENT_DIRECTORY ?? '', { recursive: true });
    await accounts.storage.write(orphan, 'fixture sin referencia');
    const sweep = await reconcileIdentityDocuments(database, accounts, new Date(Date.now() + 2 * 60 * 60 * 1000));
    expect(sweep).toMatchObject({ removed: 1, compromised: 1 });
    expect(await accounts.storage.exists(orphan)).toBe(false);
    expect(await database.identityDocument.findUniqueOrThrow({ where: { id: document.id } })).toMatchObject({ status: 'COMPROMETIDO' });
    const audit = await database.outboxEvent.findMany({ where: { aggregateId: document.id, type: 'security.audit.recorded' } });
    expect(audit.map((event) => event.payload)).toContainEqual(expect.objectContaining({
      action: 'TAMPER', result: 'ERROR', reasonCode: 'FILE_MISSING', resourceId: document.id,
    }));
  });

  it('detecta una alteración aunque el documento esté disponible y no haya antivirus', async () => {
    const response = await register(fields(), png);
    expect(response.statusCode).toBe(201);
    const document = await database.identityDocument.findFirstOrThrow({ where: { userId: response.json().data.id } });
    await database.identityDocument.update({ where: { id: document.id }, data: { status: 'DISPONIBLE' } });
    await writeFile(join(env.IDENTITY_DOCUMENT_DIRECTORY ?? '', document.storageKey), 'sobre alterado');
    const accounts = identityAccountsConfig(env);
    expect(await reconcileIdentityDocuments(database, accounts)).toMatchObject({ compromised: 1 });
    expect(await reconcileIdentityDocuments(database, accounts)).toMatchObject({ compromised: 0 });
    const audit = await database.outboxEvent.findMany({ where: { aggregateId: document.id, type: 'security.audit.recorded' } });
    expect(audit).toHaveLength(2);
    expect(audit.map((event) => event.payload)).toContainEqual(expect.objectContaining({
      action: 'TAMPER', result: 'ERROR', reasonCode: 'INTEGRITY_FAILED', resourceId: document.id,
    }));
  });

  it('siembra los IDs compartidos con documentos ficticios y MFA sin duplicar cuentas', async () => {
    const passwordFile = join(workspace, 'demo-password.txt');
    const mfaFile = join(workspace, 'demo-mfa.json');
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const staffMfa = Object.fromEntries(['admin', 'auditor', 'verificador', 'verificador2'].map((key) => [
      key, Array.from(randomBytes(32), (byte) => alphabet[byte % 32]).join(''),
    ]));
    await Promise.all([writeFile(passwordFile, password), writeFile(mfaFile, JSON.stringify(staffMfa))]);
    const demoEnv = { ...env, IDENTITY_DEMO_PASSWORD_FILE: passwordFile, IDENTITY_DEMO_MFA_FILE: mfaFile };
    expect(await seed(database, demoEnv)).toBe(DEMO_USERS.length);
    expect(await seed(database, demoEnv)).toBe(0);
    const fixtures = await database.user.findMany({
      where: { id: { in: DEMO_USERS.map(({ id }) => id) } }, orderBy: { id: 'asc' },
      include: { mfa: true, documents: true, roles: true },
    });
    expect(fixtures.map(({ id, status }) => ({ id, status }))).toEqual(DEMO_USERS.map(({ id, status }) => ({ id, status })));
    expect(fixtures.every(({ documents }) => documents.length === 1)).toBe(true);
    expect(fixtures.filter(({ mfa }) => mfa?.enabledAt).length).toBe(4);
  });
});
