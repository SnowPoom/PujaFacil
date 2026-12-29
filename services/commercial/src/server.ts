import { createBroker, loadServiceConfig, startService } from '@pf/server';
import { buildApp } from './app.js';
import { createDatabase } from './infrastructure/prisma.js';

const config = loadServiceConfig('commercial');
const database = createDatabase(config.databaseUrl);
const broker = createBroker(config.broker);
const app = await buildApp({ config, database, broker });
await startService(app, { broker, outbox: database });
