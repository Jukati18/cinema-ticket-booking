import { loginSchema, registerSchema } from '@cinema/shared/auth';
import { env } from '../config/env.js';
import { ApiError } from '../utils/api-error.js';
import { z } from 'zod';

const verificationSchema = z.object({ token: z.string().min(1).max(4096) });

const refreshCookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: env.COOKIE_SECURE,
  path: '/auth',
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
};

function parseBody(schema, body) {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    code: issue.code,
    message: issue.message,
  }));
  throw new ApiError(400, 'VALIDATION_ERROR', 'Request body is invalid', details);
}

export function createAuthController(authService) {
  return {
    verifyEmail: async (req, res, next) => {
      try {
        await authService.verifyEmail(parseBody(verificationSchema, req.body).token);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
    register: async (req, res, next) => {
      try {
        // requestId travels inside the input object so the service signature stays the same.
        const user = await authService.register({ ...parseBody(registerSchema, req.body), requestId: req.id });
        res.status(202).json({ data: { status: 'VERIFICATION_PENDING', user } });
      } catch (error) {
        next(error);
      }
    },

    login: async (req, res, next) => {
      try {
        const result = await authService.login({ ...parseBody(loginSchema, req.body), requestId: req.id });
        res.cookie('cinema_refresh', result.refreshToken, refreshCookieOptions);
        res.json({
          data: { accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user },
        });
      } catch (error) {
        next(error);
      }
    },

    logout: async (req, res, next) => {
      try {
        await authService.logout(req.cookies.cinema_refresh);
        const { httpOnly, sameSite, secure, path } = refreshCookieOptions;
        res.clearCookie('cinema_refresh', { httpOnly, sameSite, secure, path });
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },

    refresh: async (req, res, next) => {
      try {
        const token = req.cookies.cinema_refresh;
        if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'Refresh cookie is required');
        const result = await authService.refresh(token);
        res.cookie('cinema_refresh', result.refreshToken, refreshCookieOptions);
        res.json({
          data: { accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user },
        });
      } catch (error) {
        next(error);
      }
    },
  };
}

export { refreshCookieOptions };
