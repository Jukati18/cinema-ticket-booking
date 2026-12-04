import { createHmac } from 'node:crypto';
import { ApiError } from './api-error.js';
import { safeEqual } from './crypto.js';

export const WEBHOOK_MAX_SKEW_SECONDS = 300;

export function computeSignature(secret, timestamp, rawBody) {
  return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
}

// signature = hex(HMAC-SHA256(secret, "<unix seconds>.<raw body>")); the body carries eventId.
export function signWebhook(secret, rawBody, now = new Date()) {
  const timestamp = String(Math.floor(now.getTime() / 1000));
  return { timestamp, signature: computeSignature(secret, timestamp, rawBody) };
}

export function verifyWebhook({ secret, timestamp, signature, rawBody, now = new Date() }) {
  const invalid = () => new ApiError(401, 'WEBHOOK_SIGNATURE_INVALID', 'Webhook HMAC signature does not match payload');
  if (!/^\d{10}$/.test(timestamp ?? '') || !/^[a-f0-9]{64}$/.test(signature ?? '')) throw invalid();
  // Verify the signature first: the timestamp is part of the signed message.
  if (!safeEqual(signature, computeSignature(secret, timestamp, rawBody))) throw invalid();
  const skew = Math.abs(Math.floor(now.getTime() / 1000) - Number(timestamp));
  if (skew > WEBHOOK_MAX_SKEW_SECONDS) {
    throw new ApiError(401, 'WEBHOOK_TIMESTAMP_EXPIRED', 'Webhook timestamp is outside the allowed 5-minute window');
  }
}

// In-memory replay guard. Core will persist eventId as the primary key of payment_events instead.
export function createReplayGuard({ ttlMs = 10 * 60 * 1000, now = () => Date.now() } = {}) {
  const seen = new Map();
  return {
    // Returns true the first time an eventId is seen, false for a replay.
    markSeen(eventId) {
      const current = now();
      for (const [id, at] of seen) if (current - at > ttlMs) seen.delete(id);
      if (seen.has(eventId)) return false;
      seen.set(eventId, current);
      return true;
    },
  };
}