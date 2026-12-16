import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';

const profile = {
  id: '4f4d9d91-5324-4f30-a54e-a73567eb8cf7',
  email: 'an@example.com',
  fullName: 'Nguyen Van An',
  phone: '0901234567',
  role: 'customer',
  status: 'active',
  emailVerified: true,
  cinemaId: null,
};

function appWith(overrides = {}) {
  const authService = {
    register: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    authenticateAccessToken: vi.fn().mockResolvedValue({ userId: profile.id, role: 'customer', cinemaId: null }),
    getProfile: vi.fn().mockResolvedValue(profile),
    updateProfile: vi.fn().mockImplementation(async (_userId, input) => ({ ...profile, ...input })),
    ...overrides,
  };
  return { app: createApp({ authService, logger: pino({ enabled: false }) }), authService };
}

describe('profile routes', () => {
  it('requires a Bearer access token', async () => {
    const { app, authService } = appWith();
    const response = await request(app).get('/me');
    expect(response.status).toBe(401);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    expect(response.body.error.requestId).toBe(response.headers['x-request-id']);
    expect(authService.getProfile).not.toHaveBeenCalled();
  });

  it('returns a filtered profile', async () => {
    const { app, authService } = appWith();
    const response = await request(app).get('/me').set('Authorization', 'Bearer valid-token');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.user).toEqual(profile);
    expect(JSON.stringify(response.body)).not.toMatch(/password|hash|token/i);
    expect(authService.getProfile).toHaveBeenCalledWith(profile.id);
  });

  it('updates fullName and clears phone with null', async () => {
    const { app, authService } = appWith();
    const response = await request(app)
      .patch('/me')
      .set('Authorization', 'Bearer valid-token')
      .send({ fullName: '  An Nguyen  ', phone: null });
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.user).toMatchObject({ fullName: 'An Nguyen', phone: null });
    expect(authService.updateProfile).toHaveBeenCalledWith(profile.id, { fullName: 'An Nguyen', phone: null });
  });

  it.each([
    ['an empty body', {}],
    ['an unknown field', { nickname: 'An' }],
    ['a protected email field', { email: 'new@example.com' }],
    ['a protected role field', { role: 'admin' }],
    ['a protected status field', { status: 'active' }],
    ['a protected cinema field', { cinemaId: '1f2c27ad-b173-4eb3-9651-e889997e8514' }],
    ['a protected password field', { password: 'new-password' }],
    ['an overlong phone', { phone: '1'.repeat(33) }],
  ])('rejects %s', async (_label, body) => {
    const { app, authService } = appWith();
    const response = await request(app).patch('/me').set('Authorization', 'Bearer valid-token').send(body);
    expect(response.status).toBe(400);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(authService.updateProfile).not.toHaveBeenCalled();
  });
});
