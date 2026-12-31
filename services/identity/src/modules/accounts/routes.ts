import multipart from '@fastify/multipart';
import { identityProfilePatchSchema } from '@pf/contracts';
import { HttpError, success } from '@pf/server';
import { requireActor } from '@pf/server/security/guards';
import { requireSameOrigin } from '@pf/server/security/origin';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { identityMultipartLimits, parseRegistration, readIdentityForm } from './schemas.js';
import type { AccountsService } from './service.js';

const profilePath = '/api/identity/me';
const noCache = 'private, no-store';

export async function registerAccountRoutes(app: FastifyInstance, accounts: AccountsService): Promise<void> {
  await app.register(multipart, { limits: identityMultipartLimits, preservePath: true });
  async function readDocument(request: FastifyRequest, actorId?: string) {
    try {
      return await readIdentityForm(request);
    } catch (error) {
      if (error instanceof app.multipartErrors.RequestFileTooLargeError ||
        (error instanceof HttpError && error.code === 'PAYLOAD_TOO_LARGE')) {
        await accounts.recordRejectedDocument(request.id, 'PAYLOAD_TOO_LARGE', actorId);
      }
      throw error;
    }
  }
  let uploadsInProgress = 0;
  async function withUpload<T>(operation: () => Promise<T>): Promise<T> {
    if (uploadsInProgress >= 2) throw new HttpError(429, 'RATE_LIMITED', 'Hay documentos en proceso. Intenta en unos segundos.');
    uploadsInProgress++;
    try {
      return await operation();
    } finally {
      uploadsInProgress--;
    }
  }

  app.post('/api/identity/auth/register', async (request, reply) => {
    requireSameOrigin(request);
    const registered = await withUpload(async () => {
      const { fields, identity } = await readDocument(request);
      return accounts.register(parseRegistration(fields), identity, request.id);
    });
    return reply.header('cache-control', noCache).code(201).send(success(registered));
  });

  app.get(profilePath, async (request, reply) => {
    const actor = await requireActor(request, { active: false });
    return reply.header('cache-control', noCache).send(success(await accounts.profile(actor)));
  });

  app.patch(profilePath, async (request, reply) => {
    requireSameOrigin(request);
    const actor = await requireActor(request, { active: false });
    const user = request.isMultipart()
      ? await withUpload(async () => {
        const { fields, identity } = await readDocument(request, actor.userId);
        const contact = Object.keys(fields).length > 0 ? identityProfilePatchSchema.parse(fields) : {};
        return accounts.patchProfile(actor, contact, identity, request.id);
      })
      : await accounts.patchProfile(actor, identityProfilePatchSchema.parse(request.body), undefined, request.id);
    return reply.header('cache-control', noCache).send(success(user));
  });
}
