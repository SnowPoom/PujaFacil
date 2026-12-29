import { expect, it } from 'vitest';
import { z } from 'zod';
import { eventEnvelopeSchema, eventPayloadSchemas, eventTypes } from '../src/index.js';

/** Si cambia el contrato, actualiza el archivo con: npm test --workspace=@pf/contracts -- -u */
it('el JSON Schema publicado coincide con el contrato de eventos', async () => {
  const variants = eventTypes.map((type) =>
    eventEnvelopeSchema.extend({ type: z.literal(type), payload: eventPayloadSchemas[type] }),
  );
  const schema = z.toJSONSchema(z.union(variants));
  await expect(`${JSON.stringify({ title: 'EventEnvelope v1', ...schema }, null, 2)}\n`).toMatchFileSnapshot(
    '../schemas/event-envelope.schema.json',
  );
});
