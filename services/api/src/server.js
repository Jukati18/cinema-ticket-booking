import { createApp } from './app.js';
import { env } from './config/env.js';
import { assertProductionServiceToken } from './config/require-service-token.js';
import { db } from './db/client.js';
import { startBookingEmailJob } from './jobs/booking-email.job.js';
import { startHoldExpiryJob } from './jobs/hold-expiry.job.js';
import { startShowtimeStatusJob } from './jobs/showtime-status.job.js';
import { EmailDeliveryRepository } from './repositories/email-delivery.repository.js';
import { logger } from './utils/logger.js';
import { createNotificationClient } from './utils/service-clients.js';

// Fail fast before opening the port or starting background jobs.
assertProductionServiceToken({ nodeEnv: process.env.NODE_ENV, privateKey: env.SERVICE_TOKEN_PRIVATE_KEY });

const notificationClient = createNotificationClient({
  baseUrl: env.NOTIFICATION_SERVICE_URL,
  apiKey: env.INTERNAL_API_KEY,
  logger,
});
const server = createApp({ notificationClient }).listen(env.PORT, () => {
  logger.info({ port: env.PORT, service: env.SERVICE_NAME }, 'API listening');
});

const holdExpiryJob = startHoldExpiryJob(db, { logger });
const showtimeStatusJob = startShowtimeStatusJob(db, { logger });
const bookingEmailJob = startBookingEmailJob(new EmailDeliveryRepository(db), notificationClient, { logger });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    holdExpiryJob.stop();
    showtimeStatusJob.stop();
    const deliveryStopped = bookingEmailJob.stop();
    server.close(async () => {
      await deliveryStopped;
      await db.destroy();
      process.exit(0);
    });
  });
}
