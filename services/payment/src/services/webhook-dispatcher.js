import { logger as defaultLogger } from '../utils/logger.js';
import { signWebhook } from '../utils/webhook-signature.js';

// Cloud free tiers sleep when idle; UPSTREAM_TIMEOUT_MS (default 15000) avoids 504 on cold start.
function defaultTimeoutMs() {
  const parsed = Number(process.env.UPSTREAM_TIMEOUT_MS);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 15000;
}

// Sends signed webhooks to Core. Retries network errors, 5xx and 429; never throws.
export function createWebhookDispatcher({
  url,
  secret,
  fetchImpl = fetch,
  timeoutMs = defaultTimeoutMs(),
  maxAttempts = 3,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => new Date(),
  logger = defaultLogger,
}) {
  return {
    async send(event, { requestId } = {}) {
      const rawBody = JSON.stringify(event);
      const context = { requestId, eventId: event.eventId, eventType: event.eventType };
      let lastFailure;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        // Sign again on every attempt so the timestamp stays fresh; eventId stays the same.
        const { timestamp, signature } = signWebhook(secret, rawBody, now());
        try {
          const headers = {
            'Content-Type': 'application/json',
            'X-Webhook-Timestamp': timestamp,
            'X-Webhook-Signature': signature,
          };
          // Tracing only: the header is not part of the signed message.
          if (requestId) headers['X-Request-Id'] = requestId;
          const response = await fetchImpl(url, {
            method: 'POST',
            headers,
            body: rawBody,
            signal: AbortSignal.timeout(timeoutMs),
          });
          if (response.ok) return true;
          if (response.status < 500 && response.status !== 429) {
            logger.error({ ...context, status: response.status }, 'Webhook rejected by Core');
            return false;
          }
          lastFailure = { status: response.status };
        } catch (error) {
          lastFailure = { errorType: error.name };
          // Network error or timeout: fall through and retry.
        }
        if (attempt < maxAttempts) await sleep(500 * attempt);
      }
      logger.error({ ...context, ...lastFailure, attempts: maxAttempts }, 'Webhook not delivered');
      return false;
    },
  };
}