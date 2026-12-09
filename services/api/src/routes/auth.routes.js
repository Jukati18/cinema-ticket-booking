import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import { env } from '../config/env.js';
import { authRateLimit } from '../middlewares/rate-limit.middleware.js';
import { ApiError } from '../utils/api-error.js';

function requireAllowedOrigin(req, _res, next) {
  const origin = req.get('origin');
  if (origin && !env.AUTH_ALLOWED_ORIGINS.includes(origin)) {
    return next(new ApiError(403, 'INVALID_ORIGIN', 'Origin is not allowed for session requests'));
  }
  return next();
}

export function createAuthRouter(authService, options = {}) {
  const router = Router();
  const controller = createAuthController(authService);
  const limiter = options.limiter ?? authRateLimit();

  router.post('/register', limiter, controller.register);
  router.post('/verify-email', limiter, controller.verifyEmail);
  router.post('/login', limiter, controller.login);
  router.post('/refresh', requireAllowedOrigin, controller.refresh);
  router.post('/logout', requireAllowedOrigin, controller.logout);
  return router;
}
