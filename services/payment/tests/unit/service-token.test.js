import { generateKeyPairSync } from 'node:crypto';
import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { signServiceToken, verifyServiceToken } from '../../src/utils/service-token.js';

const pem = (pair) => ({
  publicKeyPem: pair.publicKey.export({ type: 'spki', format: 'pem' }),
  privateKeyPem: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }),
});
const core = pem(generateKeyPairSync('ed25519'));
const attacker = pem(generateKeyPairSync('ed25519'));

const claims = { issuer: 'cinema-core', audience: 'payment-service', scope: 'payments:write' };
const options = { publicKeyPem: core.publicKeyPem, issuer: 'cinema-core', audience: 'payment-service', requiredScope: 'payments:write' };
const sign = (overrides = {}) => signServiceToken({ privateKeyPem: core.privateKeyPem, ...claims, ...overrides });

describe('Ed25519 service token', () => {
  it('accepts a valid token and exposes its claims', async () => {
    const payload = await verifyServiceToken(await sign(), options);
    expect(payload).toMatchObject({ iss: 'cinema-core', aud: 'payment-service', sub: 'core-api' });
    expect(payload.exp - payload.iat).toBe(60);
  });

  it('rejects a token for another audience', async () => {
    await expect(verifyServiceToken(await sign({ audience: 'notification-service' }), options)).rejects.toMatchObject({ status: 401 });
  });

  it('rejects a token from another issuer', async () => {
    await expect(verifyServiceToken(await sign({ issuer: 'someone-else' }), options)).rejects.toMatchObject({ status: 401 });
  });

  it('rejects an expired token', async () => {
    const token = await sign({ now: new Date(Date.now() - 120_000) });
    await expect(verifyServiceToken(token, options)).rejects.toMatchObject({ status: 401 });
  });

  it('rejects a token that lives longer than 60 seconds', async () => {
    await expect(verifyServiceToken(await sign({ lifetimeSeconds: 300 }), options)).rejects.toMatchObject({ status: 401 });
  });

  it('rejects a token signed with another key', async () => {
    const token = await signServiceToken({ privateKeyPem: attacker.privateKeyPem, ...claims });
    await expect(verifyServiceToken(token, options)).rejects.toMatchObject({ status: 401 });
  });

  it('rejects a token without the required scope with 403', async () => {
    await expect(verifyServiceToken(await sign({ scope: 'payments:read' }), options)).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });

  it('rejects alg:none and HS256 tokens', async () => {
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"x"}').toString('base64url')}.`;
    await expect(verifyServiceToken(none, options)).rejects.toMatchObject({ status: 401 });
    const hs256 = await new SignJWT({ scope: 'payments:write' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('cinema-core')
      .setAudience('payment-service')
      .setIssuedAt()
      .setExpirationTime('60s')
      .sign(new TextEncoder().encode('x'.repeat(32)));
    await expect(verifyServiceToken(hs256, options)).rejects.toMatchObject({ status: 401 });
  });
});