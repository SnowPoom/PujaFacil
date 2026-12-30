import { defineConfig } from 'vitest/config';

/** Requiere `npm run test:stack:up`: usa contenedores desechables, nunca la base de .env. */
export default defineConfig({
  // The outbox tests clear their shared test database between cases.
  test: { include: ['tests/integration/**/*.test.ts'], globalSetup: ['tests/integration/setup.ts'], fileParallelism: false, testTimeout: 30_000, hookTimeout: 30_000 },
});
