import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createAuthController } from '../controllers/auth.controller.js';
import { env } from '../config/env.js';
import { ApiError, errorBody } from '../utils/api-error.js';

function authRateLimit() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      const error = new ApiError(429, 'RATE_LIMITED', 'Too many authentication attempts');
      res.status(error.status).json(errorBody(error, req.id));
    },
  });
}

function requireAllowedOrigin(req, _res, next) {
  const origin = req.get('origin');
  if (origin && !env.AUTH_ALLOWED_ORIGINS.includes(origin)) {
    return next(new ApiError(403, 'INVALID_ORIGIN', 'Origin is not allowed for refresh requests'));
  }
  return next();
}

export function createAuthRouter(authService) {
  const router = Router();
  const controller = createAuthController(authService);
  const limiter = authRateLimit();

  router.post('/register', limiter, controller.register);
  router.post('/login', limiter, controller.login);
  router.post('/refresh', requireAllowedOrigin, controller.refresh);
  return router;
}
