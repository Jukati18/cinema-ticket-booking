import { createApp } from './app.js';
import { env } from './config/env.js';
import { db } from './db/client.js';
import { startHoldExpiryJob } from './jobs/hold-expiry.job.js';
import { logger } from './utils/logger.js';

const server = createApp().listen(env.PORT, () => {
  logger.info({ port: env.PORT, service: env.SERVICE_NAME }, 'API listening');
});

const holdExpiryJob = startHoldExpiryJob(db, { logger });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    holdExpiryJob.stop();
    server.close(async () => {
      await db.destroy();
      process.exit(0);
    });
  });
}
