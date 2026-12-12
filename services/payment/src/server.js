import knexfile from '../knexfile.js';
import { createApp } from './app.js';
import { assertNotCoreDatabase } from './config/database-url.js';
import { env } from './config/env.js';
import { db } from './db/client.js';

// Check the URL Knex actually uses, which may come from the root .env loaded by knexfile.js.
assertNotCoreDatabase(knexfile.connection);

const server = createApp({ db }).listen(env.PORT, () => {
  console.log(`[${env.SERVICE_NAME}] listening on :${env.PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async () => {
      await db.destroy();
      process.exit(0);
    });
  });
}
