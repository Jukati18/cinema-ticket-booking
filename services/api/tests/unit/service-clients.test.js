import { generateKeyPairSync } from 'node:crypto';
import { importSPKI, jwtVerify } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { createNotificationClient, createPaymentClient } from '../../src/utils/service-clients.js';

const pair = generateKeyPairSync('ed25519');
const privateKeyPem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
const serviceToken = { privateKeyPem, issuer: 'cinema-core', audience: 'payment-service' };
const body = { bookingId: 'b1', method: 'mock_card', totalAmount: 1000, expiresAt: '2026-12-05T03:07:00.000Z' };
const accepted = () => vi.fn(async () => new Response(JSON.stringify({ data: { id: 'p1' } }), { status: 202 }));

describe('booking email Notification client', () => {
  it('requires SMTP acceptance and uses the internal API key', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ data: { status: 'accepted', messageId: 'm1' } }), { status: 202 }));
    const client = createNotificationClient({ baseUrl: 'http://notification.test', apiKey: 'test-key', fetchImpl });
    await expect(client.sendBookingConfirmation({ bookingCode: 'CB7K3M9P' }))
      .resolves.toEqual({ status: 'accepted', messageId: 'm1' });
    expect(fetchImpl.mock.calls[0][1].headers['X-Api-Key']).toBe('test-key');
  });

  it.each([[400, 'rejected'], [401, 'rejected'], [429, 'retry'], [502, 'retry']])(
    'classifies HTTP %i as %s', async (httpStatus, status) => {
      const fetchImpl = async () => new Response(null, { status: httpStatus });
      const client = createNotificationClient({ baseUrl: 'http://notification.test', fetchImpl });
      await expect(client.sendBookingConfirmation({})).resolves.toMatchObject({ status });
    },
  );

  it('treats a network failure as retryable without exposing the exception', async () => {
    const fetchImpl = async () => { throw new Error('private request information'); };
    const client = createNotificationClient({ baseUrl: 'http://notification.test', fetchImpl });
    await expect(client.sendBookingConfirmation({})).resolves.toEqual({ status: 'retry', code: 'NOTIFICATION_UNREACHABLE' });
  });
});

describe('payment client service authentication', () => {
  it('sends a verifiable Ed25519 token and no API key', async () => {
    const fetchImpl = accepted();
    const client = createPaymentClient({ baseUrl: 'http://payment.test', apiKey: 'k'.repeat(32), serviceToken, fetchImpl });
    await client.createPayment(body, { idempotencyKey: 'key-1' });
    const { headers } = fetchImpl.mock.calls[0][1];
    expect(headers['X-Api-Key']).toBeUndefined();
    const token = headers.Authorization.replace('Bearer ', '');
    const { payload } = await jwtVerify(token, await importSPKI(publicKeyPem, 'EdDSA'), {
      algorithms: ['EdDSA'], issuer: 'cinema-core', audience: 'payment-service',
    });
    expect(payload.scope).toBe('payments:write');
    expect(payload.exp - payload.iat).toBe(60);
  });

  it('signs a fresh token for every call', async () => {
    const fetchImpl = accepted();
    const client = createPaymentClient({ baseUrl: 'http://payment.test', apiKey: 'k'.repeat(32), serviceToken, fetchImpl });
    await client.createPayment(body, { idempotencyKey: 'key-1' });
    await client.createPayment(body, { idempotencyKey: 'key-2' });
    const [first, second] = fetchImpl.mock.calls.map(([, init]) => init.headers.Authorization);
    expect(first).not.toBe(second);
  });

  it('falls back to the API key when no private key is configured', async () => {
    const fetchImpl = accepted();
    const client = createPaymentClient({ baseUrl: 'http://payment.test', apiKey: 'k'.repeat(32), fetchImpl });
    await client.createPayment(body, { idempotencyKey: 'key-1' });
    const { headers } = fetchImpl.mock.calls[0][1];
    expect(headers['X-Api-Key']).toBe('k'.repeat(32));
    expect(headers.Authorization).toBeUndefined();
  });

  it('maps an auth rejection from the payment service to 502', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'INVALID_API_KEY' } }), { status: 401 }));
    const client = createPaymentClient({ baseUrl: 'http://payment.test', apiKey: 'k'.repeat(32), serviceToken, fetchImpl });
    await expect(client.createPayment(body, { idempotencyKey: 'key-1' })).rejects.toMatchObject({
      status: 502, code: 'UPSTREAM_UNAVAILABLE',
    });
  });
});
