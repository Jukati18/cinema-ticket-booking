import { describe, expect, it, vi } from 'vitest';
import { createWebhookDispatcher } from '../../src/services/webhook-dispatcher.js';
import { verifyWebhook } from '../../src/utils/webhook-signature.js';

const secret = 'test-webhook-secret-that-is-at-least-32-chars';
const event = { eventId: 'evt-1', eventType: 'payment.succeeded', bookingId: 'b', paymentId: 'p' };
const silent = { error: () => {} };

function dispatcher(fetchImpl) {
  return createWebhookDispatcher({ url: 'http://core.test/hook', secret, fetchImpl, sleep: async () => {}, logger: silent });
}

describe('webhook dispatcher', () => {
  it('sends a body that Core can verify with the shared secret', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200 }));
    expect(await dispatcher(fetchImpl).send(event)).toBe(true);
    const [, init] = fetchImpl.mock.calls[0];
    expect(() =>
      verifyWebhook({
        secret,
        timestamp: init.headers['X-Webhook-Timestamp'],
        signature: init.headers['X-Webhook-Signature'],
        rawBody: init.body,
      }),
    ).not.toThrow();
    expect(JSON.parse(init.body).eventId).toBe('evt-1');
  });

  it('retries 5xx responses and keeps the same eventId', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200 });
    expect(await dispatcher(fetchImpl).send(event)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][1].body).toBe(fetchImpl.mock.calls[1][1].body);
  });

  it('does not retry a 4xx response', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 401 }));
    expect(await dispatcher(fetchImpl).send(event)).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('gives up after three failed attempts without throwing', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    expect(await dispatcher(fetchImpl).send(event)).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});