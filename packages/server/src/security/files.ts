import type { FileKind } from '@pf/contracts';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFStream, type PDFObject } from 'pdf-lib';
import sharp from 'sharp';
import { HttpError } from '../errors.js';

const IMAGE_LIMIT = 10 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;

const formats = {
  jpeg: { mime: 'image/jpeg', extensions: ['jpg', 'jpeg'] },
  png: { mime: 'image/png', extensions: ['png'] },
  webp: { mime: 'image/webp', extensions: ['webp'] },
  pdf: { mime: 'application/pdf', extensions: ['pdf'] },
} as const;
type Format = keyof typeof formats;

export interface FileUpload {
  filename: string;
  mimeType: string;
  bytes: Buffer;
}

export interface SanitizedFile {
  bytes: Buffer;
  mimeType: (typeof formats)[Format]['mime'];
}

const invalidFile = (message: string) => new HttpError(400, 'INVALID_FILE', message);
const tooLarge = () => new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Se permiten imágenes de hasta 10 MiB y PDF de hasta 20 MiB.');

function signature(bytes: Buffer): Format | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (bytes.toString('ascii', 0, 5) === '%PDF-') return 'pdf';
  return undefined;
}

const activePdfNames = new Set([
  'AA', 'OpenAction', 'JS', 'JavaScript', 'Launch', 'URI', 'GoToR', 'GoToE', 'SubmitForm', 'ImportData',
  'EmbeddedFile', 'EmbeddedFiles', 'EF', 'FileAttachment', 'AcroForm', 'XFA', 'RichMedia', 'RichMediaExecute',
  'Rendition', 'Movie', 'Sound', '3D', 'Screen',
]);

async function validatePdf(bytes: Buffer): Promise<void> {
  try {
    const header = bytes.toString('latin1', 0, 12);
    const end = bytes.toString('latin1', Math.max(0, bytes.length - 1024));
    if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(header) || !/%%EOF[\t\n\f\r ]*$/.test(end)) {
      throw invalidFile('La estructura del PDF no es válida.');
    }
    const pdf = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false });
    const pending: PDFObject[] = pdf.context.enumerateIndirectObjects().map(([, value]) => value);
    while (pending.length > 0) {
      const object = pending.pop();
      if (object instanceof PDFName && activePdfNames.has(object.decodeText())) {
        throw invalidFile('El PDF contiene funciones interactivas o archivos adjuntos.');
      }
      if (object instanceof PDFDict) {
        for (const [key, value] of object.entries()) pending.push(key, value);
      } else if (object instanceof PDFArray) {
        for (let index = 0; index < object.size(); index++) pending.push(object.get(index));
      } else if (object instanceof PDFStream) {
        pending.push(object.dict);
      }
    }
    if (pdf.getPageCount() < 1) throw invalidFile('El PDF debe contener al menos una página.');
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw invalidFile('El PDF está dañado, cifrado o tiene una estructura no válida.');
  }
}

/** Validates the declared and actual format, recoding images without their original metadata. */
export async function sanitizeUpload(upload: FileUpload, kind: FileKind): Promise<SanitizedFile> {
  const { bytes, filename, mimeType } = upload;
  if (bytes.length === 0) throw invalidFile('El archivo está vacío.');
  if (bytes.length > MAX_DOCUMENT_BYTES) throw tooLarge();
  // Check the complete supplied filename before deriving an extension. It is never persisted.
  const extension = /^([^./\\:\p{Cc}\p{Cf}]+)\.([a-z0-9]+)$/iu.exec(filename)?.[2]?.toLowerCase();
  if (!extension || filename.length > 180) throw invalidFile('Usa un nombre sin rutas ni dobles extensiones.');
  const format = signature(bytes);
  const allowed = format && (kind === 'IDENTIDAD' || (kind === 'FOTO' && format !== 'pdf') ||
    (kind === 'CERTIFICADO' && format === 'pdf'));
  if (!format || !allowed || !formats[format].extensions.some((value) => value === extension) ||
    (mimeType && mimeType !== 'application/octet-stream' && mimeType !== formats[format].mime)) {
    throw invalidFile('El contenido, la extensión y el tipo del archivo deben coincidir.');
  }
  if (format === 'pdf') {
    await validatePdf(bytes);
    return { bytes, mimeType: formats.pdf.mime };
  }
  if (bytes.length > IMAGE_LIMIT) throw tooLarge();
  try {
    const image = sharp(bytes, { limitInputPixels: 16_000_000, failOn: 'warning' });
    const metadata = await image.metadata();
    if (metadata.format !== format || (metadata.pages ?? 1) > 1) {
      throw invalidFile('La imagen debe ser estática y del formato indicado.');
    }
    const sanitized = await image.autoOrient().toFormat(format).timeout({ seconds: 5 }).toBuffer();
    if (sanitized.length > IMAGE_LIMIT) throw tooLarge();
    return { bytes: sanitized, mimeType: formats[format].mime };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw invalidFile('La imagen está dañada o no se puede procesar.');
  }
}
