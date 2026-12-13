import { z } from 'zod';
import { resolveDatabaseUrl } from './database-url.js';

// Env is validated at startup (fail fast). Add new variables to the schema AND to .env.example.
const DEV_API_KEY = 'local-development-payment-api-key-change-me';
const DEV_WEBHOOK_SECRET = 'local-development-webhook-secret-change-me-32';

const booleanString = z.enum(['true', 'false']).default('false').transform((value) => value === 'true');

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3002),
    SERVICE_NAME: z.string().default('payment'),
    // Connection string of the cinema_payment database. PAYMENT_DATABASE_URL takes precedence.
    DATABASE_URL: z.string().min(1),
    // Shared secret for Core -> Payment calls (compared in constant time).
    PAYMENT_API_KEY: z.string().min(32).default(DEV_API_KEY),
    // HMAC key used to sign Payment -> Core webhooks.
    WEBHOOK_SECRET: z.string().min(32).default(DEV_WEBHOOK_SECRET),
    WEBHOOK_TARGET_URL: z.url().default('http://localhost:3001/api/v1/internal/webhooks/payments'),
    // Ed25519 public key (PEM, newlines may be written as \n).
    // Required in production. Optional elsewhere: without it only API key auth works.
    SERVICE_TOKEN_PUBLIC_KEY: z
      .string()
      .optional()
      .transform((value) => (value ? value.replace(/\\n/g, '\n') : undefined)),
    SERVICE_TOKEN_ISSUER: z.string().min(1).default('cinema-core'),
    SERVICE_TOKEN_AUDIENCE: z.string().min(1).default('payment-service'),
    PAYMENT_SIMULATION_DELAY_MS: z.coerce.number().int().min(0).max(60000).default(2000),
    // Lets callers force a failed outcome with X-Demo-Scenario. Never allowed in production.
    PAYMENT_ALLOW_DEMO_SCENARIOS: booleanString,
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV !== 'production') return;
    const fail = (path, message) => context.addIssue({ code: 'custom', path: [path], message });
    if (value.PAYMENT_API_KEY === DEV_API_KEY) fail('PAYMENT_API_KEY', 'Replace the development API key in production');
    if (value.WEBHOOK_SECRET === DEV_WEBHOOK_SECRET) fail('WEBHOOK_SECRET', 'Replace the development webhook secret in production');
    if (!value.SERVICE_TOKEN_PUBLIC_KEY) fail('SERVICE_TOKEN_PUBLIC_KEY', 'An Ed25519 public key is required in production');
    if (value.PAYMENT_ALLOW_DEMO_SCENARIOS) fail('PAYMENT_ALLOW_DEMO_SCENARIOS', 'Demo scenarios must be disabled in production');
  });

export const env = envSchema.parse({ ...process.env, DATABASE_URL: resolveDatabaseUrl() });
