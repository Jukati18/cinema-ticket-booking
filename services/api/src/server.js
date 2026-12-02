import { createApp } from './app.js';
import { env } from './config/env.js';
import { db } from './db/client.js';
import { logger } from './utils/logger.js';

const server = createApp().listen(env.PORT, () => {
  logger.info({ port: env.PORT, service: env.SERVICE_NAME }, 'API listening');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async () => {
      await db.destroy();
      process.exit(0);
    });
  });
}
