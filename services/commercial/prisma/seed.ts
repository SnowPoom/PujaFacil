import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { demoCommercialId, demoUser, type DemoUserKey } from '@pf/contracts/demo-fixtures';
import { z } from 'zod';
import type { ArticleStatus, AuctionStatus, Prisma, ReviewStatus } from '../generated/prisma/index.js';
import { createDatabase, type Database } from '../src/infrastructure/prisma.js';

/**
 * Datos ficticios de commercial. Propietario: Antony (A1).
 * Solo referencia los IDs de `@pf/contracts/demo-fixtures`; no consulta Identity.
 * Los expedientes no llevan fotos ni certificados hasta que C5 aporte el almacenamiento.
 */
const HOUR = 60 * 60 * 1000;
const MIN_INCREMENT = 10;

const catalogSchema = z.array(z.object({
  title: z.string().min(5).max(100),
  category: z.string().min(2).max(60),
  description: z.string().min(20).max(2000),
  price: z.number().positive(),
  city: z.string().min(1),
}));

interface Lot {
  status: ArticleStatus;
  owner?: DemoUserKey;
  /** Verificador asignado. Un lote pendiente sin verificador queda por asignar. */
  verifier?: DemoUserKey;
  auction?: Extract<AuctionStatus, 'ACTIVA' | 'PROGRAMADA'>;
  withBids?: boolean;
}

const approved: Lot = { status: 'APROBADO', verifier: 'verificador' };
const auctioned: Lot = { status: 'ASOCIADO_SUBASTA', verifier: 'verificador', auction: 'ACTIVA' };

/** Una entrada por artículo de assets/catalog.json, en el mismo orden. */
const lots: Lot[] = [
  { ...auctioned, withBids: true },
  { ...auctioned, auction: 'PROGRAMADA' },
  approved,
  { status: 'PENDIENTE_REVISION', verifier: 'verificador' },
  { status: 'REQUIERE_CORRECCIONES', verifier: 'verificador' },
  { status: 'BORRADOR' },
  { status: 'RECHAZADO', verifier: 'verificador' },
  { ...approved, owner: 'comerciante' },
  auctioned,
  auctioned,
  // El comerciante también es comprador: sirve para probar que no puede pujar por su propio lote.
  { ...auctioned, owner: 'comerciante' },
  { ...auctioned, auction: 'PROGRAMADA' },
  { status: 'PENDIENTE_REVISION' },
  approved,
  approved,
  { status: 'BORRADOR' },
  approved,
  approved,
  approved,
  approved,
  approved,
  approved,
  { status: 'PENDIENTE_REVISION', verifier: 'verificador2' },
  { status: 'BORRADOR', owner: 'comerciante' },
];

function reviewOutcome(status: ArticleStatus): { status: ReviewStatus; comments?: string } {
  switch (status) {
    case 'PENDIENTE_REVISION':
      return { status: 'PENDIENTE' };
    case 'REQUIERE_CORRECCIONES':
      return { status: 'REQUIERE_CORRECCIONES', comments: 'Adjunta una fotografía de la parte posterior y confirma el número de serie antes de reenviar el expediente.' };
    case 'RECHAZADO':
      return { status: 'RECHAZADO', comments: 'La procedencia declarada no permite confirmar la descripción comercial del artículo.' };
    default:
      return { status: 'APROBADO', comments: 'Descripción y procedencia revisadas. El artículo es apto para su publicación.' };
  }
}

async function createAuction(
  tx: Prisma.TransactionClient, index: number, articleId: string, price: number, lot: Lot, now: number,
): Promise<void> {
  if (!lot.auction) return;
  const active = lot.auction === 'ACTIVA';
  // Puja de cada comprador, sin BidOperation: el comprobante exige firmas reales y no se simula.
  const buyers = lot.withBids ? (['comprador1', 'comprador2'] as const) : [];
  const auction = await tx.auction.create({
    data: {
      id: demoCommercialId(index + 300),
      articleId,
      articleVersion: 1,
      startingPrice: price.toFixed(2),
      minIncrement: MIN_INCREMENT.toFixed(2),
      opensAt: new Date(now + (active ? -3 : 24) * HOUR),
      closesAt: new Date(now + (active ? 48 : 72) * HOUR),
      status: lot.auction,
      version: 1 + buyers.length,
      createdById: demoUser('admin').id,
      buyerFee: '25.00',
      sellerCommission: '50.00',
      deliveryTerms: 'Retiro en la casa de subastas o entrega coordinada después de confirmar el pago.',
    },
  });
  for (const [position, buyer] of buyers.entries()) {
    const at = new Date(now - 2 * HOUR + position * 60_000);
    await tx.bid.create({
      data: {
        id: demoCommercialId(index * 10 + position + 400),
        auctionId: auction.id,
        buyerId: demoUser(buyer).id,
        alias: `Postor ${position + 1}`,
        amount: (price + position * MIN_INCREMENT).toFixed(2),
        requestId: `seed-${index}-${position}`,
        receivedAt: at,
        acceptedAt: at,
        sequence: position + 1,
      },
    });
  }
}

/** Devuelve cuántos artículos creó. Los que ya existen se conservan con sus decisiones, fechas y subastas. */
export async function seed(database: Database): Promise<number> {
  const file = await readFile(new URL('./assets/catalog.json', import.meta.url), 'utf8');
  const catalog = catalogSchema.length(lots.length).parse(JSON.parse(file));
  const now = Date.now();
  let created = 0;
  for (const [index, item] of catalog.entries()) {
    const lot = lots[index];
    const id = demoCommercialId(index + 100);
    if (!lot || await database.article.findUnique({ where: { id }, select: { id: true } })) continue;
    await database.$transaction(async (tx) => {
      await tx.article.create({
        data: {
          id,
          ownerId: demoUser(lot.owner ?? 'vendedor').id,
          title: item.title,
          description: item.description,
          category: item.category,
          condition: index % 3 === 0 ? 'Excelente' : 'Muy bueno',
          provenance: `Colección particular en ${item.city}. El propietario aporta registro de adquisición y documentación para revisión de la casa de subastas.`,
          initialPrice: item.price.toFixed(2),
          status: lot.status,
          createdAt: new Date(now - (48 - index) * HOUR),
        },
      });
      if (lot.verifier) {
        const outcome = reviewOutcome(lot.status);
        await tx.review.create({
          data: {
            id: demoCommercialId(index + 200),
            articleId: id,
            articleVersion: 1,
            verifierId: demoUser(lot.verifier).id,
            ...outcome,
            assignedAt: new Date(now - 6 * HOUR),
            decidedAt: outcome.status === 'PENDIENTE' ? null : new Date(now - 5 * HOUR),
          },
        });
      }
      await createAuction(tx, index, id, item.price, lot, now);
    });
    created += 1;
  }
  return created;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const database = createDatabase(process.env['COMMERCIAL_DATABASE_URL'] ?? '');
  try {
    console.log(`Seed de Commercial: ${await seed(database)} artículos ficticios creados.`);
  } finally {
    await database.$disconnect();
  }
}
