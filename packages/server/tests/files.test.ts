import { PDFDocument, PDFName } from 'pdf-lib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { MAX_DOCUMENT_BYTES, sanitizeUpload } from '../src/security/files.js';

const pixel = { create: { width: 2, height: 2, channels: 3, background: '#234567' } } as const;

describe('validación compartida de documentos', () => {
  it('reconoce las imágenes por contenido y elimina EXIF al recodificar', async () => {
    const original = await sharp(pixel).jpeg().withExif({ IFD0: { Artist: 'Fixture sintetico' } }).toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();
    const clean = await sanitizeUpload({ filename: 'foto.jpeg', mimeType: 'image/jpeg', bytes: original }, 'FOTO');
    expect(clean.mimeType).toBe('image/jpeg');
    expect((await sharp(clean.bytes).metadata()).exif).toBeUndefined();
    for (const format of ['png', 'webp'] as const) {
      const bytes = await sharp(pixel).toFormat(format).toBuffer();
      const converted = await sanitizeUpload({ filename: `foto.${format}`, mimeType: `image/${format}`, bytes }, 'IDENTIDAD');
      expect((await sharp(converted.bytes).metadata()).format).toBe(format);
    }
  });

  it('analiza PDF reales y rechaza PDF dañados o con acciones interactivas', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage();
    const bytes = Buffer.from(await pdf.save());
    const upload = { filename: 'documento.pdf', mimeType: 'application/pdf', bytes };
    await expect(sanitizeUpload(upload, 'CERTIFICADO')).resolves.toEqual({ bytes, mimeType: upload.mimeType });
    await expect(sanitizeUpload(upload, 'FOTO')).rejects.toMatchObject({ statusCode: 400 });
    await expect(sanitizeUpload({ ...upload, bytes: Buffer.from('%PDF-1.7\ncontenido inválido\n%%EOF') }, 'IDENTIDAD'))
      .rejects.toMatchObject({ statusCode: 400 });
    pdf.catalog.set(PDFName.of('OpenAction'), page.ref);
    await expect(sanitizeUpload({ ...upload, bytes: Buffer.from(await pdf.save()) }, 'IDENTIDAD'))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  it('rechaza rutas, dobles extensiones, MIME incongruente y límites de tamaño', async () => {
    const bytes = await sharp(pixel).png().toBuffer();
    const upload = { filename: 'foto.png', mimeType: 'image/png', bytes };
    for (const filename of ['../foto.png', 'archivo.tar.png', 'foto.pdf']) {
      await expect(sanitizeUpload({ ...upload, filename }, 'IDENTIDAD')).rejects.toMatchObject({ statusCode: 400 });
    }
    await expect(sanitizeUpload({ ...upload, mimeType: 'application/pdf' }, 'IDENTIDAD')).rejects.toMatchObject({ statusCode: 400 });
    const largeImage = Buffer.alloc(10 * 1024 * 1024 + 1);
    bytes.copy(largeImage);
    await expect(sanitizeUpload({ ...upload, bytes: largeImage }, 'IDENTIDAD')).rejects.toMatchObject({ statusCode: 413 });
    await expect(sanitizeUpload({ ...upload, bytes: Buffer.alloc(MAX_DOCUMENT_BYTES + 1) }, 'IDENTIDAD'))
      .rejects.toMatchObject({ statusCode: 413 });
  });
});
