import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { ApiError } from '../src/utils/api-error.js';

const user = {
  id: '4f4d9d91-5324-4f30-a54e-a73567eb8cf7',
  email: 'an@example.com',
  fullName: 'Nguyen Van An',
  role: 'customer',
  status: 'active',
  emailVerified: true,
};

function appWith(overrides = {}) {
  const authService = {
    register: vi.fn().mockResolvedValue({ ...user, emailVerified: false }),
    login: vi.fn().mockResolvedValue({ accessToken: 'access-token', refreshToken: 'refresh-token', expiresIn: 900, user }),
    refresh: vi.fn().mockResolvedValue({ accessToken: 'new-access-token', refreshToken: 'next-refresh-token', expiresIn: 900, user }),
    logout: vi.fn().mockResolvedValue(undefined),
    authenticateAccessToken: vi.fn().mockResolvedValue({ userId: user.id, role: user.role, cinemaId: null }),
    getProfile: vi.fn(),
    updateProfile: vi.fn(),
    ...overrides,
  };
  return { app: createApp({ authService, logger: pino({ enabled: false }) }), authService };
}

describe('authentication routes', () => {
  it('registers an unverified account without returning credentials', async () => {
    const { app, authService } = appWith();
    const response = await request(app).post('/auth/register').send({
      fullName: 'Nguyen Van An',
      email: ' AN@Example.com ',
      password: 'strong-password',
    });

    expect(response.status).toBe(202);
    expect(response.body.data.status).toBe('VERIFICATION_PENDING');
    expect(authService.register).toHaveBeenCalledWith(expect.objectContaining({ email: 'an@example.com' }));
    expect(JSON.stringify(response.body)).not.toMatch(/password|hash/i);
  });

  it('rejects invalid registration data and client-assigned roles', async () => {
    const { app, authService } = appWith();
    const response = await request(app).post('/auth/register').send({
      fullName: 'A', email: 'bad', password: 'short', role: 'admin',
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.length).toBeGreaterThan(0);
    expect(authService.register).not.toHaveBeenCalled();
  });

  it('returns the established duplicate email error', async () => {
    const { app } = appWith({
      register: vi.fn().mockRejectedValue(new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'Already exists')),
    });
    const response = await request(app).post('/auth/register').send({
      fullName: 'Nguyen Van An', email: 'an@example.com', password: 'strong-password',
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  it('logs in and sets the protected refresh cookie', async () => {
    const { app } = appWith();
    const response = await request(app).post('/auth/login').send({ email: 'an@example.com', password: 'strong-password' });
    const cookie = response.headers['set-cookie'][0];
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.expiresIn).toBe(900);
    expect(cookie).toContain('cinema_refresh=refresh-token');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/auth');
    expect(cookie).not.toContain('Secure');
  });

  it('sets Secure on both login and refresh cookies in production', async () => {
    const { authService } = appWith();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('COOKIE_SECURE', 'true');
    vi.resetModules();
    try {
      const { createApp: createProductionApp } = await import('../src/app.js');
      const app = createProductionApp({ authService, logger: pino({ enabled: false }) });
      const login = await request(app).post('/auth/login').send({ email: 'an@example.com', password: 'strong-password' });
      const refresh = await request(app).post('/auth/refresh').set('Cookie', 'cinema_refresh=refresh-token');
      for (const response of [login, refresh]) {
        expect(response.status).toBe(200);
        expect(response.headers['set-cookie'][0]).toMatch(/; Secure(?:;|$)/);
      }
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('revokes the current refresh session and clears its cookie on logout', async () => {
    const { app, authService } = appWith();
    const response = await request(app).post('/auth/logout')
      .set('Origin', 'http://localhost:5173').set('Cookie', 'cinema_refresh=session-token');
    expect(response.status).toBe(204);
    expect(authService.logout).toHaveBeenCalledWith('session-token');
    expect(response.headers['set-cookie'][0]).toMatch(/^cinema_refresh=; Path=\/auth; Expires=/);
  });

  it('rotates a refresh cookie and rejects a missing cookie', async () => {
    const { app, authService } = appWith();
    const success = await request(app)
      .post('/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', 'cinema_refresh=old-refresh-token');
    expect(success.status).toBe(200);
    expect(success.headers['cache-control']).toBe('no-store');
    expect(authService.refresh).toHaveBeenCalledWith('old-refresh-token');
    expect(success.headers['set-cookie'][0]).toContain('cinema_refresh=next-refresh-token');

    const missing = await request(app).post('/auth/refresh').set('Origin', 'http://localhost:5173');
    expect(missing.status).toBe(401);
    expect(missing.headers['cache-control']).toBe('no-store');
    expect(missing.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('reports token reuse', async () => {
    const { app } = appWith({
      refresh: vi.fn().mockRejectedValue(new ApiError(401, 'REFRESH_TOKEN_REUSED', 'Reuse detected')),
    });
    const reused = await request(app).post('/auth/refresh').set('Cookie', 'cinema_refresh=old-token');
    expect(reused.status).toBe(401);
    expect(reused.body.error.code).toBe('REFRESH_TOKEN_REUSED');
  });
});
