import { defineConfig } from 'vitest/config';

/** Requiere `npm run test:stack:up`: usa contenedores desechables, nunca la base de .env. */
export default defineConfig({
  test: { include: ['tests/integration/**/*.test.ts'], globalSetup: ['tests/integration/setup.ts'], testTimeout: 30_000, hookTimeout: 30_000 },
});
