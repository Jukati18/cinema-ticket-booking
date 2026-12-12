import { createHmac, randomUUID } from 'node:crypto';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { BookingsService } from '../src/services/bookings.service.js';

const secret = 'test-webhook-secret-at-least-32-chars';
const path = '/api/v1/internal/webhooks/payments';

function setup() {
  const bookingsService = new BookingsService({}, { webhookSecret: secret });
  bookingsService.handlePaymentWebhook = vi.fn().mockResolvedValue({ data: { received: true } });
  const app = createApp({
    bookingsService,
    logger: pino({ enabled: false }),
    globalLimiter: (_req, _res, next) => next(),
  });
  return { app, bookingsService };
}

function signed(rawBody, offsetSeconds = 0) {
  const timestamp = String(Math.floor(Date.now() / 1000) + offsetSeconds);
  const signature = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return { timestamp, signature };
}

const send = (app, rawBody, { timestamp, signature }) =>
  request(app).post(path).set('Content-Type', 'application/json')
    .set('X-Webhook-Timestamp', timestamp).set('X-Webhook-Signature', signature).send(rawBody);

const event = () => JSON.stringify({
  eventId: randomUUID(), eventType: 'payment.succeeded', bookingId: randomUUID(), paymentId: randomUUID(),
  refundId: null, totalAmount: 1000, failureCode: null, occurredAt: new Date().toISOString(),
});

describe('payment webhook authentication order', () => {
  it('returns 401 for a forged signature even when the body is invalid', async () => {
    const { app, bookingsService } = setup();
    const res = await send(app, '{"unexpected":true}', { timestamp: String(Math.floor(Date.now() / 1000)), signature: '0'.repeat(64) });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('WEBHOOK_SIGNATURE_INVALID');
    expect(bookingsService.handlePaymentWebhook).not.toHaveBeenCalled();
  });

  it('validates the body only after the signature is accepted', async () => {
    const { app } = setup();
    const raw = '{"unexpected":true}';
    const res = await send(app, raw, signed(raw));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a correctly signed webhook older than 5 minutes', async () => {
    const { app } = setup();
    const raw = event();
    const res = await send(app, raw, signed(raw, -400));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('WEBHOOK_TIMESTAMP_EXPIRED');
  });

  it('hands a verified, well-formed event to the booking service', async () => {
    const { app, bookingsService } = setup();
    const raw = event();
    const res = await send(app, raw, signed(raw));
    expect(res.status).toBe(200);
    expect(bookingsService.handlePaymentWebhook).toHaveBeenCalledWith({
      payload: expect.objectContaining({ eventType: 'payment.succeeded' }),
    });
  });
});