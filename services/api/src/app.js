import { randomUUID } from 'node:crypto';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { db } from './db/client.js';
import { AdminOperationsRepository } from './repositories/admin-operations.repository.js';
import { AdminUsersRepository } from './repositories/admin-users.repository.js';
import { AuthRepository } from './repositories/auth.repository.js';
import { BookingsRepository } from './repositories/bookings.repository.js';
import { BookingHistoryRepository } from './repositories/booking-history.repository.js';
import { CatalogRepository } from './repositories/catalog.repository.js';
import { CheckInRepository } from './repositories/check-in.repository.js';
import { HoldsRepository } from './repositories/holds.repository.js';
import { PricingRepository } from './repositories/pricing.repository.js';
import { ScreensRepository } from './repositories/screens.repository.js';
import { ShowtimesRepository } from './repositories/showtimes.repository.js';
import { createAdminOperationsRouter } from './routes/admin-operations.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createBookingsRouter } from './routes/bookings.routes.js';
import { createBookingHistoryRouter } from './routes/booking-history.routes.js';
import { createCatalogRouter } from './routes/catalog.routes.js';
import { createCheckInRouter } from './routes/check-in.routes.js';
import { createDocsRouter } from './routes/docs.routes.js';
import healthRouter from './routes/health.routes.js';
import { createHoldsRouter } from './routes/holds.routes.js';
import { createPricingRouter } from './routes/pricing.routes.js';
import { createProfileRouter } from './routes/profile.routes.js';
import { createScreensRouter } from './routes/screens.routes.js';
import { createShareRouter } from './routes/share.routes.js';
import { createShowtimesRouter } from './routes/showtimes.routes.js';
import { globalRateLimit } from './middlewares/rate-limit.middleware.js';
import { AuthService } from './services/auth.service.js';
import { BookingsService } from './services/bookings.service.js';
import { CatalogService } from './services/catalog.service.js';
import { CheckInService } from './services/check-in.service.js';
import { HoldsService } from './services/holds.service.js';
import { PricingService } from './services/pricing.service.js';
import { ScreensService } from './services/screens.service.js';
import { ShowtimesService } from './services/showtimes.service.js';
import { ApiError, errorBody } from './utils/api-error.js';
import { logger } from './utils/logger.js';
import { createNotificationClient, createPaymentClient } from './utils/service-clients.js';

function noStore(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

export function createApp(options = {}) {
  const app = express();
  const database = options.db ?? db;
  const appLogger = options.logger ?? logger;
  const catalogService = options.catalogService ?? new CatalogService(new CatalogRepository(database));
  const checkInService = options.checkInService ??
    new CheckInService(new CheckInRepository(database), options.checkInNow);
  const screensService = options.screensService ?? new ScreensService(new ScreensRepository(database));
  const showtimesService = options.showtimesService ?? new ShowtimesService(new ShowtimesRepository(database));
  const holdsService =
    options.holdsService ??
    new HoldsService(new HoldsRepository(database), {
      holdTtlSeconds: options.holdTtlSeconds,
      maxActiveHoldsPerIp: options.maxActiveHoldsPerIp,
    });
  const pricingService = options.pricingService ?? new PricingService(new PricingRepository(database));
  const paymentClient =
    options.paymentClient ??
    createPaymentClient({
      baseUrl: env.PAYMENT_SERVICE_URL,
      apiKey: env.PAYMENT_API_KEY,
      serviceToken: {
        privateKeyPem: env.SERVICE_TOKEN_PRIVATE_KEY,
        issuer: env.SERVICE_TOKEN_ISSUER,
        audience: env.SERVICE_TOKEN_AUDIENCE,
      },
    });
  const notificationClient =
    options.notificationClient ??
    createNotificationClient({
      baseUrl: env.NOTIFICATION_SERVICE_URL,
      apiKey: env.INTERNAL_API_KEY,
      logger: appLogger,
    });
  const bookingsService =
    options.bookingsService ??
    new BookingsService(new BookingsRepository(database), {
      paymentClient,
      webhookSecret: options.webhookSecret ?? env.WEBHOOK_SECRET,
      logger: appLogger,
    });
  const authService = options.authService ?? new AuthService(new AuthRepository(database), { notificationClient });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    pinoHttp({
      logger: appLogger,
      genReqId: (req, res) => {
        const requestId = req.headers['x-request-id']?.slice(0, 128) || randomUUID();
        res.setHeader('X-Request-Id', requestId);
        return requestId;
      },
    }),
  );
  app.use(compression());
  app.route('/me').get(noStore).patch(noStore);
  app.post(['/auth/login', '/auth/refresh'], noStore);
  app.use(
    cors({
      credentials: true,
      origin(origin, callback) {
        if (!origin || env.AUTH_ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
        return callback(new ApiError(403, 'INVALID_ORIGIN', 'Origin is not allowed'));
      },
    }),
  );
  app.use(
    express.json({
      limit: '100kb',
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    }),
  );
  app.use(cookieParser());

  app.use('/health', healthRouter);
  app.use('/docs', createDocsRouter());
  app.use(options.globalLimiter ?? globalRateLimit());
  app.use('/share', createShareRouter({ catalogService, showtimesService }));
  app.use('/auth', createAuthRouter(authService, { limiter: options.authLimiter }));
  app.use('/me', createProfileRouter(authService));
  app.use('/api/v1', createAdminOperationsRouter({
    users: new AdminUsersRepository(database),
    operations: new AdminOperationsRepository(database),
    showtimesService,
    authService,
  }));
  app.use('/api/v1', createBookingHistoryRouter(new BookingHistoryRepository(database), authService));
  app.use('/api/v1', createCatalogRouter(catalogService, authService));
  app.use('/api/v1', createScreensRouter(screensService, authService));
  app.use('/api/v1', createShowtimesRouter(showtimesService, authService));
  app.use('/api/v1', createHoldsRouter(holdsService, authService, { holdLimiter: options.holdLimiter }));
  app.use('/api/v1', createPricingRouter(pricingService, authService));
  app.use('/api/v1', createBookingsRouter(bookingsService, authService, { lookupLimiter: options.lookupLimiter }));
  app.use('/api/v1', createCheckInRouter(checkInService, authService));

  app.use((req, res) => {
    const error = new ApiError(404, 'NOT_FOUND', 'Route not found');
    res.status(error.status).json(errorBody(error, req.id));
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    let normalized = err;
    if (err.type === 'entity.too.large') normalized = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
    if (err.type === 'entity.parse.failed') normalized = new ApiError(400, 'VALIDATION_ERROR', 'Request body contains invalid JSON');
    if (!(normalized instanceof ApiError)) {
      req.log.error({ err: normalized }, 'Unhandled request error');
      normalized = new ApiError(500, 'INTERNAL_ERROR', 'Internal server error');
    }
    res.status(normalized.status).json(errorBody(normalized, req.id));
  });

  return app;
}