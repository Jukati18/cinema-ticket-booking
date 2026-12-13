import { generateKeyPairSync, randomUUID } from 'node:crypto';
import pino from 'pino';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { InMemoryPaymentRepository } from '../../src/repositories/payment.repository.js';
import { PaymentService } from '../../src/services/payment.service.js';
import { signServiceToken } from '../../src/utils/service-token.js';

const apiKey = 'test-payment-api-key-that-is-at-least-32-chars';
const pair = generateKeyPairSync('ed25519');
const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
const privateKeyPem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
const issuer = 'cinema-core';
const audience = 'payment-service';

const logger = pino({ enabled: false });

function build(authOverrides = {}) {
  const events = [];
  const scheduled = [];
  const dispatcher = { send: vi.fn(async (event) => events.push(event)) };
  const paymentService = new PaymentService({
    repository: new InMemoryPaymentRepository(),
    logger,
    dispatcher,
    config: { simulationDelayMs: 2000, allowDemoScenarios: true },
    schedule: (fn, ms) => scheduled.push({ fn, ms }),
    now: () => new Date('2026-12-05T03:00:00.000Z'),
  });
  const app = createApp({
    paymentService,
    logger,
    authConfig: { apiKey, publicKeyPem, issuer, audience, ...authOverrides },
  });
  const flush = async () => {
    for (const task of scheduled.splice(0)) await task.fn();
  };
  return { app, dispatcher, events, scheduled, flush };
}

const payload = (overrides = {}) => ({
  bookingId: randomUUID(),
  method: 'mock_card',
  totalAmount: 245000,
  expiresAt: '2026-12-05T03:07:00.000Z',
  ...overrides,
});
const keyHeader = { 'X-Api-Key': apiKey };
const post = (app, path, body, { key = randomUUID(), auth = keyHeader, headers = {} } = {}) =>
  request(app).post(`/api/v1/internal${path}`).set('Idempotency-Key', key).set(auth).set(headers).send(body);

describe('service authentication', () => {
  it('rejects requests without credentials', async () => {
    const { app } = build();
    const response = await request(app).post('/api/v1/internal/payments').set('Idempotency-Key', randomUUID()).send(payload());
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_API_KEY');
  });

  it('rejects a wrong API key', async () => {
    const { app } = build();
    const response = await post(app, '/payments', payload(), { auth: { 'X-Api-Key': 'wrong-key-wrong-key-wrong-key-wrong-key' } });
    expect(response.status).toBe(401);
  });

  it('accepts a valid service token', async () => {
    const { app } = build();
    const token = await signServiceToken({ privateKeyPem, issuer, audience, scope: 'payments:write' });
    const response = await post(app, '/payments', payload(), { auth: { Authorization: `Bearer ${token}` } });
    expect(response.status).toBe(202);
  });

  it('rejects a service token for another audience', async () => {
    const { app } = build();
    const token = await signServiceToken({ privateKeyPem, issuer, audience: 'notification-service', scope: 'payments:write' });
    const response = await post(app, '/payments', payload(), { auth: { Authorization: `Bearer ${token}` } });
    expect(response.status).toBe(401);
  });

  it('returns 403 when the token lacks the scope', async () => {
    const { app } = build();
    const token = await signServiceToken({ privateKeyPem, issuer, audience, scope: 'payments:read' });
    const response = await post(app, '/payments', payload(), { auth: { Authorization: `Bearer ${token}` } });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});

describe('service token required (production mode)', () => {
  afterEach(() => vi.unstubAllEnvs());

  const bearer = async () => ({
    Authorization: `Bearer ${await signServiceToken({ privateKeyPem, issuer, audience, scope: 'payments:write' })}`,
  });

  it('rejects a correct X-Api-Key', async () => {
    const { app, scheduled } = build({ requireServiceToken: true });
    const response = await post(app, '/payments', payload());
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_API_KEY');
    expect(scheduled).toHaveLength(0);
  });

  it('accepts a valid Ed25519 token', async () => {
    const { app } = build({ requireServiceToken: true });
    const response = await post(app, '/payments', payload(), { auth: await bearer() });
    expect(response.status).toBe(202);
  });

  it('rejects every credential when no public key is configured', async () => {
    const { app } = build({ requireServiceToken: true, publicKeyPem: undefined });
    expect((await post(app, '/payments', payload())).status).toBe(401);
    expect((await post(app, '/payments', payload(), { auth: await bearer() })).status).toBe(401);
  });

  it('is enabled by default when NODE_ENV is production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const { app } = build();
    expect((await post(app, '/payments', payload())).status).toBe(401);
    expect((await post(app, '/payments', payload(), { auth: await bearer() })).status).toBe(202);
  });
});

describe('X-Request-Id propagation to webhooks', () => {
  it('passes the incoming request id to dispatcher.send for payments and refunds', async () => {
    const { app, dispatcher, flush } = build();
    const body = payload();
    const created = await post(app, '/payments', body, { headers: { 'X-Request-Id': 'req-payment-1' } });
    expect(created.headers['x-request-id']).toBe('req-payment-1');
    await flush();
    expect(dispatcher.send).toHaveBeenLastCalledWith(expect.objectContaining({ eventType: 'payment.succeeded' }), {
      requestId: 'req-payment-1',
    });

    const refund = { paymentId: created.body.data.id, bookingId: body.bookingId, totalAmount: 245000, reason: 'booking_cancelled' };
    await post(app, '/refunds', refund, { headers: { 'X-Request-Id': 'req-refund-1' } });
    await flush();
    expect(dispatcher.send).toHaveBeenLastCalledWith(expect.objectContaining({ eventType: 'refund.succeeded' }), {
      requestId: 'req-refund-1',
    });
  });

  it('generates a request id when the caller sends none', async () => {
    const { app, dispatcher, flush } = build();
    const response = await post(app, '/payments', payload());
    await flush();
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(dispatcher.send).toHaveBeenCalledWith(expect.any(Object), { requestId: response.headers['x-request-id'] });
  });
});

describe('POST /internal/payments', () => {
  it('creates a pending payment and never leaks secrets', async () => {
    const { app, scheduled } = build();
    const body = payload();
    const response = await post(app, '/payments', body);
    expect(response.status).toBe(202);
    expect(response.body.data).toMatchObject({ bookingId: body.bookingId, method: 'mock_card', totalAmount: 245000, status: 'pending' });
    expect(scheduled).toHaveLength(1);
    expect(JSON.stringify(response.body)).not.toContain(apiKey);
  });

  it('validates the body and the Idempotency-Key header', async () => {
    const { app } = build();
    const invalid = await post(app, '/payments', payload({ totalAmount: 0 }));
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    const extra = await post(app, '/payments', { ...payload(), role: 'admin' });
    expect(extra.status).toBe(400);
    const noKey = await request(app).post('/api/v1/internal/payments').set(keyHeader).send(payload());
    expect(noKey.status).toBe(400);
  });

  it('replays the same result for the same key and payload', async () => {
    const { app, scheduled } = build();
    const body = payload();
    const key = randomUUID();
    const first = await post(app, '/payments', body, { key });
    const second = await post(app, '/payments', body, { key });
    expect(second.status).toBe(202);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(scheduled).toHaveLength(1);
  });

  it('rejects the same key with a different payload', async () => {
    const { app } = build();
    const key = randomUUID();
    await post(app, '/payments', payload(), { key });
    const conflict = await post(app, '/payments', payload(), { key });
    expect(conflict.status).toBe(422);
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
  });

  it('rejects a deadline that already passed', async () => {
    const { app } = build();
    const response = await post(app, '/payments', payload({ expiresAt: '2026-12-05T02:59:00.000Z' }));
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('HOLD_EXPIRED');
  });

  it('allows only one pending payment per booking', async () => {
    const { app } = build();
    const body = payload();
    await post(app, '/payments', body);
    const second = await post(app, '/payments', body);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('PAYMENT_IN_PROGRESS');
  });

  it('sends payment.succeeded to Core after the simulated delay', async () => {
    const { app, events, scheduled, flush } = build();
    const body = payload();
    const created = await post(app, '/payments', body);
    expect(scheduled[0].ms).toBe(2000);
    await flush();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      eventType: 'payment.succeeded',
      bookingId: body.bookingId,
      paymentId: created.body.data.id,
      refundId: null,
      failureCode: null,
      totalAmount: 245000,
    });
    expect(events[0].eventId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('sends payment.failed when the demo scenario asks for it', async () => {
    const { app, events, flush } = build();
    await post(app, '/payments', payload(), { headers: { 'X-Demo-Scenario': 'failed' } });
    await flush();
    expect(events[0]).toMatchObject({ eventType: 'payment.failed', failureCode: 'PAYMENT_FAILED' });
  });

  it('sends payment.expired when the deadline comes before the simulated result', async () => {
    const { app, events, scheduled, flush } = build();
    await post(app, '/payments', payload({ expiresAt: '2026-12-05T03:00:01.000Z' }));
    expect(scheduled[0].ms).toBe(1000);
    await flush();
    expect(events[0].eventType).toBe('payment.expired');
  });
});

describe('POST /internal/refunds', () => {
  async function paidBooking() {
    const context = build();
    const body = payload();
    const created = await post(context.app, '/payments', body);
    await context.flush();
    context.events.length = 0;
    return { ...context, paymentId: created.body.data.id, bookingId: body.bookingId };
  }
  const refundBody = (paymentId, bookingId, overrides = {}) => ({
    paymentId,
    bookingId,
    totalAmount: 245000,
    reason: 'booking_cancelled',
    ...overrides,
  });

  it('refunds a succeeded payment and reports refund.succeeded', async () => {
    const { app, events, flush, paymentId, bookingId } = await paidBooking();
    const response = await post(app, '/refunds', refundBody(paymentId, bookingId));
    expect(response.status).toBe(202);
    expect(response.body.data).toMatchObject({ paymentId, status: 'pending', reason: 'booking_cancelled' });
    await flush();
    expect(events[0]).toMatchObject({ eventType: 'refund.succeeded', refundId: response.body.data.id });
  });

  it('refuses a second refund of the same payment', async () => {
    const { app, paymentId, bookingId } = await paidBooking();
    await post(app, '/refunds', refundBody(paymentId, bookingId));
    const second = await post(app, '/refunds', refundBody(paymentId, bookingId));
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('REFUND_ALREADY_COMPLETED');
  });

  it('refuses a partial refund and an unpaid payment', async () => {
    const { app, paymentId, bookingId } = await paidBooking();
    const partial = await post(app, '/refunds', refundBody(paymentId, bookingId, { totalAmount: 1000 }));
    expect(partial.status).toBe(400);

    const pending = build();
    const body = payload();
    const created = await post(pending.app, '/payments', body);
    const early = await post(pending.app, '/refunds', refundBody(created.body.data.id, body.bookingId));
    expect(early.status).toBe(422);
  });

  it('returns 404 for an unknown payment', async () => {
    const { app } = build();
    const response = await post(app, '/refunds', refundBody(randomUUID(), randomUUID()));
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
