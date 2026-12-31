import {
  auctionActionSchema, auctionBaseViewSchema, auctionCreateSchema, awardViewSchema, deliveryActionSchema, deliveryViewSchema,
  disputeReasonSchema, disputeViewSchema, orderActionResultSchema, orderActionSchema, orderViewSchema, reviewCreateSchema,
  reviewDecisionSchema, reviewHistoryItemSchema, reviewSchema,
} from '@pf/contracts';
import { loadOpenApi } from '@pf/server';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { openApiFile } from '../src/app.js';

const requests = {
  ReviewCreate: reviewCreateSchema, ReviewDecision: reviewDecisionSchema, AuctionCreate: auctionCreateSchema,
  AuctionAction: auctionActionSchema, OrderAction: orderActionSchema, DeliveryAction: deliveryActionSchema,
  DisputeReason: disputeReasonSchema,
};
const responses = {
  Review: reviewSchema, ReviewHistoryItem: reviewHistoryItemSchema, AuctionBaseView: auctionBaseViewSchema,
  OrderView: orderViewSchema, AwardView: awardViewSchema, OrderActionResult: orderActionResultSchema,
  DeliveryView: deliveryViewSchema, DisputeView: disputeViewSchema,
};

interface Shape { properties?: Record<string, { enum?: unknown[]; const?: unknown }>; required?: string[]; oneOf?: Shape[] }

const outline = ({ properties = {}, required = [], oneOf }: Shape): unknown => oneOf?.map(outline) ?? {
  fields: Object.fromEntries(Object.entries(properties).map(([name, value]) => [name, value.enum ?? value.const ?? null])),
  required: [...required].sort(),
};

describe('OpenAPI de Commercial frente a los contratos Zod', () => {
  it.each([
    ...Object.entries(requests).map(([name, schema]) => ({ name, schema, io: 'input' as const })),
    ...Object.entries(responses).map(([name, schema]) => ({ name, schema, io: 'output' as const })),
  ])('describe $name igual que el contrato', async ({ name, schema, io }) => {
    const document = await loadOpenApi(openApiFile);
    const documented = document.components?.['schemas']?.[name] as Shape | undefined;
    expect(documented).toBeDefined();
    expect(outline(documented ?? {})).toEqual(outline(z.toJSONSchema(schema, { io }) as Shape));
  });

  it('no contiene referencias rotas', async () => {
    const document = await loadOpenApi(openApiFile);
    const references = [...JSON.stringify(document).matchAll(/"#\/components\/(\w+)\/(\w+)"/g)];
    expect(references.length).toBeGreaterThan(0);
    for (const [, section, name] of references) expect(document.components?.[section ?? '']).toHaveProperty(name ?? '');
  });
});
