import { describe, expect, it } from 'vitest';
import { createReplayGuard, signWebhook, verifyWebhook } from '../../src/utils/webhook-signature.js';

const secret = 'test-webhook-secret-that-is-at-least-32-chars';
const body = JSON.stringify({ eventId: 'evt-1', eventType: 'payment.succeeded' });
const sentAt = new Date('2026-12-05T03:00:00Z');
const after = (seconds) => new Date(sentAt.getTime() + seconds * 1000);

function failure(fn) {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return null;
}

function request(overrides = {}) {
  const { timestamp, signature } = signWebhook(secret, body, sentAt);
  return { secret, timestamp, signature, rawBody: body, now: sentAt, ...overrides };
}

describe('webhook signature', () => {
  it('accepts a correctly signed webhook', () => {
    expect(failure(() => verifyWebhook(request()))).toBeNull();
  });

  it('rejects a tampered body', () => {
    const error = failure(() => verifyWebhook(request({ rawBody: body.replace('succeeded', 'failed') })));
    expect(error).toMatchObject({ status: 401, code: 'WEBHOOK_SIGNATURE_INVALID' });
  });

  it('rejects a signature made with another secret', () => {
    const { timestamp, signature } = signWebhook('another-secret-that-is-at-least-32-chars!!', body, sentAt);
    expect(failure(() => verifyWebhook(request({ timestamp, signature })))).toMatchObject({ code: 'WEBHOOK_SIGNATURE_INVALID' });
  });

  it('rejects a malformed signature or timestamp', () => {
    expect(failure(() => verifyWebhook(request({ signature: 'abc' })))).toMatchObject({ code: 'WEBHOOK_SIGNATURE_INVALID' });
    expect(failure(() => verifyWebhook(request({ timestamp: 'yesterday' })))).toMatchObject({ code: 'WEBHOOK_SIGNATURE_INVALID' });
  });

  it('rejects a replayed timestamp header because the timestamp is signed', () => {
    const { timestamp } = signWebhook(secret, body, after(10));
    expect(failure(() => verifyWebhook(request({ timestamp })))).toMatchObject({ code: 'WEBHOOK_SIGNATURE_INVALID' });
  });

  it('rejects a webhook older than 5 minutes', () => {
    const error = failure(() => verifyWebhook(request({ now: after(301) })));
    expect(error).toMatchObject({ status: 401, code: 'WEBHOOK_TIMESTAMP_EXPIRED' });
  });

  it('rejects a webhook dated more than 5 minutes in the future', () => {
    expect(failure(() => verifyWebhook(request({ now: after(-301) })))).toMatchObject({ code: 'WEBHOOK_TIMESTAMP_EXPIRED' });
  });

  it('accepts a webhook just inside the 5-minute window', () => {
    expect(failure(() => verifyWebhook(request({ now: after(299) })))).toBeNull();
  });
});

describe('replay guard', () => {
  it('flags a repeated eventId as a replay', () => {
    const guard = createReplayGuard();
    expect(guard.markSeen('evt-1')).toBe(true);
    expect(guard.markSeen('evt-1')).toBe(false);
    expect(guard.markSeen('evt-2')).toBe(true);
  });

  it('forgets an eventId after the ttl', () => {
    let clock = 0;
    const guard = createReplayGuard({ ttlMs: 1000, now: () => clock });
    expect(guard.markSeen('evt-1')).toBe(true);
    clock = 1001;
    expect(guard.markSeen('evt-1')).toBe(true);
  });
});