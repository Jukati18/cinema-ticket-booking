import { randomUUID } from 'node:crypto';
import express from 'express';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { createInternalRouter } from './routes/internal.routes.js';
import healthRouter from './routes/health.routes.js';
import { db } from './db/client.js';
import { KnexPaymentRepository } from './repositories/payment.repository.js';
import { PaymentService } from './services/payment.service.js';
import { createWebhookDispatcher } from './services/webhook-dispatcher.js';
import { ApiError, errorBody } from './utils/api-error.js';
import { logger } from './utils/logger.js';

export function createApp(options = {}) {
  const app = express();
  const appLogger = options.logger ?? logger;
  const paymentService =
    options.paymentService ??
    new PaymentService({
      repository: options.repository ?? new KnexPaymentRepository(options.db ?? db),
      dispatcher: createWebhookDispatcher({ url: env.WEBHOOK_TARGET_URL, secret: env.WEBHOOK_SECRET, logger: appLogger }),
      logger: appLogger,
      config: {
        simulationDelayMs: env.PAYMENT_SIMULATION_DELAY_MS,
        allowDemoScenarios: env.PAYMENT_ALLOW_DEMO_SCENARIOS,
      },
    });
  const authConfig = options.authConfig ?? {
    apiKey: env.PAYMENT_API_KEY,
    publicKeyPem: env.SERVICE_TOKEN_PUBLIC_KEY,
    issuer: env.SERVICE_TOKEN_ISSUER,
    audience: env.SERVICE_TOKEN_AUDIENCE,
    requireServiceToken: env.NODE_ENV === 'production',
  };

  app.disable('x-powered-by');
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
  app.use(express.json({ limit: '100kb' }));

  app.use('/health', healthRouter);
  app.use('/api/v1/internal', createInternalRouter({ paymentService, authConfig }));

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
      req.log.error({ err: normalized }, 'Unhandled payment request error');
      normalized = new ApiError(500, 'INTERNAL_ERROR', 'Internal server error');
    }
    res.status(normalized.status).json(errorBody(normalized, req.id));
  });

  return app;
}
