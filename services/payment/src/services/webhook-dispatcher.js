import { signWebhook } from '../utils/webhook-signature.js';

// Sends signed webhooks to Core. Retries network errors, 5xx and 429; never throws.
export function createWebhookDispatcher({
  url,
  secret,
  fetchImpl = fetch,
  timeoutMs = 5000,
  maxAttempts = 3,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => new Date(),
  logger = console,
}) {
  return {
    async send(event) {
      const rawBody = JSON.stringify(event);
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        // Sign again on every attempt so the timestamp stays fresh; eventId stays the same.
        const { timestamp, signature } = signWebhook(secret, rawBody, now());
        try {
          const response = await fetchImpl(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Webhook-Timestamp': timestamp,
              'X-Webhook-Signature': signature,
            },
            body: rawBody,
            signal: AbortSignal.timeout(timeoutMs),
          });
          if (response.ok) return true;
          if (response.status < 500 && response.status !== 429) {
            logger.error(`[payment] webhook ${event.eventId} rejected with status ${response.status}`);
            return false;
          }
        } catch {
          // Network error or timeout: fall through and retry.
        }
        if (attempt < maxAttempts) await sleep(500 * attempt);
      }
      logger.error(`[payment] webhook ${event.eventId} not delivered after ${maxAttempts} attempts`);
      return false;
    },
  };
}