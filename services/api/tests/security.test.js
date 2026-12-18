import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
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
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['strict-transport-security']).toContain('max-age=');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('allows configured CORS origin and rejects another origin', async () => {
    const app = createApp({ authService: authService(), logger });
    const [origin] = env.AUTH_ALLOWED_ORIGINS;
    const allowed = await request(app).get('/health').set('Origin', origin);
    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe(origin);
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const denied = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('INVALID_ORIGIN');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it.each(['refresh', 'logout'])('rejects a foreign origin before calling the session %s service', async (operation) => {
    const service = authService({ logout: vi.fn() });
    const app = createApp({ authService: service, logger });
    const response = await request(app).post(`/auth/${operation}`)
      .set('Origin', 'https://unconfigured.example.test')
      .set('Cookie', 'cinema_refresh=test-session');

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INVALID_ORIGIN');
    expect(response.body.error.requestId).toBe(response.headers['x-request-id']);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(service[operation]).not.toHaveBeenCalled();
  });

  it('rejects an oversized JSON body before login validation', async () => {
    const service = authService();
    const app = createApp({ authService: service, logger });
    const response = await request(app).post('/auth/login').send({ padding: 'x'.repeat(101 * 1024) });

    expect(response.status).toBe(413);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.error).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE', requestId: response.headers['x-request-id'],
    });
    expect(service.login).not.toHaveBeenCalled();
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
    expect(limited.headers['cache-control']).toBe('no-store');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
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

  it('compresses large responses with gzip when the client accepts it', async () => {
    const response = await request(createApp({ authService: authService(), logger }))
      .get('/docs/openapi.json')
      .set('Accept-Encoding', 'gzip');

    expect(response.status).toBe(200);
    expect(response.headers['content-encoding']).toBe('gzip');
    expect(response.body.openapi).toBeDefined();
  });

  it('does not compress responses when the client sends no supported encoding', async () => {
    const response = await request(createApp({ authService: authService(), logger }))
      .get('/docs/openapi.json')
      .set('Accept-Encoding', 'identity');

    expect(response.status).toBe(200);
    expect(response.headers['content-encoding']).toBeUndefined();
  });
});