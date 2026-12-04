import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { authRateLimit, forgotPasswordRateLimit, globalRateLimit } from '../src/middlewares/rate-limit.middleware.js';

const logger = pino({ enabled: false });

function authService(overrides = {}) {
  return {
    register: vi.fn(),
    login: vi.fn().mockResolvedValue({
      accessToken: 'access', refreshToken: 'refresh', expiresIn: 900,
      user: { id: '4f4d9d91-5324-4f30-a54e-a73567eb8cf7', email: 'an@example.com' },
    }),
    refresh: vi.fn(),
    authenticateAccessToken: vi.fn(),
    getProfile: vi.fn(),
    updateProfile: vi.fn(),
    ...overrides,
  };
}

describe('basic API security', () => {
  it('sets Helmet headers and does not expose Express', async () => {
    const response = await request(createApp({ authService: authService(), logger })).get('/health');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('allows configured CORS origin and rejects another origin', async () => {
    const app = createApp({ authService: authService(), logger });
    const allowed = await request(app).get('/health').set('Origin', 'http://localhost:5173');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');

    const denied = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('INVALID_ORIGIN');
  });

  it('enforces the global limiter with Retry-After and request ID', async () => {
    const app = createApp({
      authService: authService(), logger,
      globalLimiter: globalRateLimit({ limit: 1, windowMs: 60_000 }),
    });
    expect((await request(app).get('/nope')).status).toBe(404);
    const limited = await request(app).get('/nope');
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(limited.body.error.requestId).toBe(limited.headers['x-request-id']);
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('does not apply the global limiter to health checks', async () => {
    const app = createApp({
      authService: authService(), logger,
      globalLimiter: globalRateLimit({ limit: 1, windowMs: 60_000 }),
    });
    expect((await request(app).get('/health')).status).toBe(200);
    expect((await request(app).get('/health')).status).toBe(200);
  });

  it('enforces the stricter login limiter', async () => {
    const app = createApp({
      authService: authService(), logger,
      authLimiter: authRateLimit({ limit: 1, windowMs: 60_000 }),
    });
    const body = { email: 'an@example.com', password: 'strong-password' };
    expect((await request(app).post('/auth/login').send(body)).status).toBe(200);
    const limited = await request(app).post('/auth/login').send(body);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('does not count 5xx responses against the quota', async () => {
    const app = createApp({
      authService: authService({ login: vi.fn().mockRejectedValue(new Error('database unavailable')) }),
      logger,
      globalLimiter: globalRateLimit({ limit: 1, windowMs: 60_000 }),
      authLimiter: authRateLimit({ limit: 10, windowMs: 60_000 }),
    });
    const body = { email: 'an@example.com', password: 'strong-password' };
    expect((await request(app).post('/auth/login').send(body)).status).toBe(500);
    expect((await request(app).post('/auth/login').send(body)).status).toBe(500);
  });

  it('exports a ready but unmounted forgot-password limiter', async () => {
    const app = express();
    app.use(forgotPasswordRateLimit({ limit: 1, windowMs: 60_000 }));
    app.post('/forgot-password', (_req, res) => res.sendStatus(204));
    expect((await request(app).post('/forgot-password')).status).toBe(204);
    const limited = await request(app).post('/forgot-password');
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
