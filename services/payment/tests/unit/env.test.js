import { describe, expect, it } from 'vitest';
import { envSchema } from '../../src/config/env.js';

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://u:p@db:5432/cinema_payment',
  PAYMENT_API_KEY: 'production-like-api-key-at-least-32-chars',
  WEBHOOK_SECRET: 'production-like-webhook-secret-32-chars',
  SERVICE_TOKEN_PUBLIC_KEY: '-----BEGIN PUBLIC KEY-----\\nfixture\\n-----END PUBLIC KEY-----',
};

const failedFields = (overrides) =>
  envSchema.safeParse({ ...production, ...overrides }).error?.issues.map((issue) => issue.path.join('.')) ?? [];

describe('payment env validation', () => {
  it('accepts a complete production configuration and expands \\n in the public key', () => {
    const value = envSchema.parse(production);
    expect(value.SERVICE_TOKEN_PUBLIC_KEY).toBe('-----BEGIN PUBLIC KEY-----\nfixture\n-----END PUBLIC KEY-----');
  });

  it.each([undefined, ''])('requires SERVICE_TOKEN_PUBLIC_KEY in production (%j)', (value) => {
    expect(failedFields({ SERVICE_TOKEN_PUBLIC_KEY: value })).toEqual(['SERVICE_TOKEN_PUBLIC_KEY']);
  });

  it.each(['development', 'test'])('does not require the public key in %s', (nodeEnv) => {
    expect(failedFields({ NODE_ENV: nodeEnv, SERVICE_TOKEN_PUBLIC_KEY: '' })).toEqual([]);
  });

  it('rejects demo scenarios in production', () => {
    expect(failedFields({ PAYMENT_ALLOW_DEMO_SCENARIOS: 'true' })).toEqual(['PAYMENT_ALLOW_DEMO_SCENARIOS']);
  });

  it('rejects the development API key and webhook secret in production', () => {
    expect(failedFields({ PAYMENT_API_KEY: undefined, WEBHOOK_SECRET: undefined })).toEqual([
      'PAYMENT_API_KEY',
      'WEBHOOK_SECRET',
    ]);
  });
});
