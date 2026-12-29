import { loadServiceConfig, startService } from '@pf/server';
import { buildApp } from './app.js';
import { createDatabase } from './infrastructure/prisma.js';

const config = loadServiceConfig('commercial');
await startService(await buildApp({ config, database: createDatabase(config.databaseUrl) }));
