import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ApiError, errorBody } from '../utils/api-error.js';

function createLimiter({ windowMs, limit, message, keyGenerator }) {
  return rateLimit({
    windowMs,
    limit,
    ...(keyGenerator ? { keyGenerator } : {}),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipFailedRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode < 500,
    handler: (req, res) => {
      const error = new ApiError(429, 'RATE_LIMITED', message);
      res.status(error.status).json(errorBody(error, req.id));
    },
  });
}

export function globalRateLimit(options = {}) {
  return createLimiter({
    windowMs: options.windowMs ?? env.GLOBAL_RATE_LIMIT_WINDOW_MS,
    limit: options.limit ?? env.GLOBAL_RATE_LIMIT_MAX,
    message: 'Too many requests',
  });
}

export function authRateLimit(options = {}) {
  return createLimiter({
    windowMs: options.windowMs ?? env.AUTH_RATE_LIMIT_WINDOW_MS,
    limit: options.limit ?? env.AUTH_RATE_LIMIT_MAX,
    message: 'Too many authentication attempts',
  });
}

export function forgotPasswordRateLimit(options = {}) {
  return createLimiter({
    windowMs: options.windowMs ?? env.FORGOT_PASSWORD_RATE_LIMIT_WINDOW_MS,
    limit: options.limit ?? env.FORGOT_PASSWORD_RATE_LIMIT_MAX,
    message: 'Too many password reset attempts',
  });
}

export function lookupRateLimit(options = {}) {
  return createLimiter({
    windowMs: options.windowMs ?? 15 * 60 * 1000,
    limit: options.limit ?? 5,
    message: 'Too many booking lookup attempts',
  });
}

export function checkInRateLimit() {
  return createLimiter({
    windowMs: 60_000,
    limit: 60,
    keyGenerator: (req) => req.auth.userId,
    message: 'Too many check-in requests',
  });
}

export function holdRateLimit(options = {}) {
  return createLimiter({
    windowMs: options.windowMs ?? 60_000,
    limit: options.limit ?? 20,
    message: 'Too many seat hold attempts. Please wait before trying again.',
  });
}
