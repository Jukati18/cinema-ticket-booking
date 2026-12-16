import { SignJWT, decodeJwt, decodeProtectedHeader } from 'jose';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { AuthService, signAccessToken, verifyAccessToken } from '../src/services/auth.service.js';

const user = { id: '4f4d9d91-5324-4f30-a54e-a73567eb8cf7', role: 'customer' };

describe('access JWT', () => {
  it('uses HS256 and the required 15-minute claims', async () => {
    const token = await signAccessToken(user);
    const header = decodeProtectedHeader(token);
    const claims = decodeJwt(token);
    expect(header.alg).toBe('HS256');
    expect(claims.iss).toBe(env.JWT_ISSUER);
    expect(claims.aud).toBe(env.JWT_AUDIENCE);
    expect(claims.sub).toBe(user.id);
    expect(claims.exp - claims.iat).toBe(900);
    await expect(verifyAccessToken(token)).resolves.toBeTruthy();
  });

  it('rejects expired tokens, wrong signatures and alg:none', async () => {
    const authService = new AuthService({});
    const app = createApp({ authService, logger: pino({ enabled: false }) });
    async function expectUnauthorized(token, code) {
      await expect(verifyAccessToken(token)).rejects.toBeTruthy();
      const response = await request(app).get('/me').auth(token, { type: 'bearer' });
      expect(response.status).toBe(401);
      expect(response.body.error).toMatchObject({ code, requestId: response.headers['x-request-id'] });
    }

    const expired = await signAccessToken(user, { issuedAt: Math.floor(Date.now() / 1000) - 901 });
    await expectUnauthorized(expired, 'TOKEN_EXPIRED');

    const wrongSecret = new TextEncoder().encode('a-different-secret-that-is-at-least-32-characters');
    const wrongSignature = await new SignJWT({ role: 'customer' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(wrongSecret);
    await expectUnauthorized(wrongSignature, 'TOKEN_INVALID');

    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"x"}').toString('base64url')}.`;
    await expectUnauthorized(none, 'TOKEN_INVALID');
  });
});
