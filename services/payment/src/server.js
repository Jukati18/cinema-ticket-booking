import knexfile from '../knexfile.js';
import { createApp } from './app.js';
import { assertNotCoreDatabase } from './config/database-url.js';
import { env } from './config/env.js';
import { db } from './db/client.js';
import { logger } from './utils/logger.js';

// Check the URL Knex actually uses, which may come from the root .env loaded by knexfile.js.
assertNotCoreDatabase(knexfile.connection);

const server = createApp({ db }).listen(env.PORT, () => {
  logger.info({ port: env.PORT, service: env.SERVICE_NAME }, 'Payment service listening');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async () => {
      await db.destroy();
      process.exit(0);
    });
  });
}
