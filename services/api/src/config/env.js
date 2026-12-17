import { z } from 'zod';

// Env is validated at startup (fail fast). Add new variables to the schema AND to .env.example.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  SERVICE_NAME: z.string().default('api'),
  DATABASE_URL: z.string().min(1).default('postgres://cinema:change-me@localhost:5432/cinema_core'),
  JWT_ACCESS_SECRET: z.string().min(32).default('local-development-access-secret-change-me-32-chars'),
  JWT_ISSUER: z.string().min(1).default('cinema-api'),
  JWT_AUDIENCE: z.string().min(1).default('cinema-web'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  AUTH_ALLOWED_ORIGINS: z.string().default('http://localhost:5173'),
  PUBLIC_WEB_URL: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() || undefined : value),
    z.url({ protocol: /^https?$/ }).optional(),
  ),
  GLOBAL_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  GLOBAL_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  FORGOT_PASSWORD_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  FORGOT_PASSWORD_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  HOLD_TTL_SECONDS: z.coerce.number().int().positive().default(420),
  PAYMENT_SERVICE_URL: z.string().url().default('http://localhost:3002'),
  PAYMENT_API_KEY: z.string().min(16).default('local-development-payment-api-key-change-me'),
  WEBHOOK_SECRET: z.string().min(16).default('local-development-webhook-secret-change-me-32'),
  NOTIFICATION_SERVICE_URL: z.string().url().default('http://localhost:3003'),
  INTERNAL_API_KEY: z.string().min(16).default('local-notification-api-key-change-me'),
  SERVICE_TOKEN_PRIVATE_KEY: z.string().optional().transform((value) => (value ? value.replace(/\\n/g, '\n') : undefined)),
  SERVICE_TOKEN_ISSUER: z.string().min(1).default('cinema-core'),
  SERVICE_TOKEN_AUDIENCE: z.string().min(1).default('payment-service'),
}).superRefine((value, context) => {
  if (value.NODE_ENV === 'production' && !value.COOKIE_SECURE) {
    context.addIssue({ code: 'custom', path: ['COOKIE_SECURE'], message: 'COOKIE_SECURE must be true in production' });
  }
});

const parsed = schema.parse(process.env);
const allowedOrigins = parsed.AUTH_ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean);

export const env = {
  ...parsed,
  AUTH_ALLOWED_ORIGINS: allowedOrigins,
  PUBLIC_WEB_URL: (parsed.PUBLIC_WEB_URL ?? allowedOrigins[0] ?? 'http://localhost:5173').replace(/\/$/, ''),
};