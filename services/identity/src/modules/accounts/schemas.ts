import { identityRegisterSchema } from '@pf/contracts';
import { HttpError } from '@pf/server';
import { MAX_DOCUMENT_BYTES, type FileUpload } from '@pf/server/security/files';
import type { FastifyRequest } from 'fastify';
import { strongPasswordSchema } from '../crypto/password.js';

const registerFieldsSchema = identityRegisterSchema.extend({ password: strongPasswordSchema });
export type RegistrationFields = ReturnType<typeof registerFieldsSchema.parse>;

const invalidForm = (message: string) => new HttpError(400, 'VALIDATION_ERROR', message);
export const identityMultipartLimits = { fileSize: MAX_DOCUMENT_BYTES, files: 1, fields: 9, parts: 10, fieldSize: 1024, fieldNameSize: 40 };

export async function readIdentityForm(request: FastifyRequest): Promise<{
  fields: Record<string, string>;
  identity: FileUpload;
}> {
  if (!request.isMultipart()) throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Envía el formulario como multipart/form-data.');
  const fields = new Map<string, string>();
  let identity: FileUpload | undefined;
  for await (const part of request.parts({ limits: identityMultipartLimits })) {
    if (part.type === 'file') {
      if (part.fieldname !== 'identidad' || identity) {
        part.file.resume();
        throw invalidForm('Envía un solo documento en el campo identidad.');
      }
      const bytes = await part.toBuffer();
      if (part.file.truncated) throw new HttpError(413, 'PAYLOAD_TOO_LARGE', 'El documento supera el tamaño permitido.');
      identity = { filename: part.filename, mimeType: part.mimetype, bytes };
    } else {
      if (part.fieldnameTruncated || part.valueTruncated || fields.has(part.fieldname) || typeof part.value !== 'string') {
        throw invalidForm('El formulario contiene un campo duplicado o no válido.');
      }
      fields.set(part.fieldname, part.value);
    }
  }
  if (!identity) throw invalidForm('Adjunta el documento de identidad.');
  return { fields: Object.fromEntries(fields), identity };
}

export function parseRegistration(fields: Record<string, string>): RegistrationFields {
  let roles: unknown;
  try {
    roles = JSON.parse(fields.roles ?? '');
  } catch {
    throw invalidForm('Indica los perfiles solicitados como un arreglo JSON.');
  }
  return registerFieldsSchema.parse({ ...fields, roles, acceptTerms: fields.acceptTerms === 'true' });
}
