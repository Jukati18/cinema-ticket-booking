import { ApiError } from '../utils/api-error.js';
import { createServiceTokenSigner } from './service-token.js';

// Cloud free tiers sleep when idle; UPSTREAM_TIMEOUT_MS (default 15000) avoids 504 on cold start.
function defaultTimeoutMs() {
  const parsed = Number(process.env.UPSTREAM_TIMEOUT_MS);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 15000;
}

export function createPaymentClient({ baseUrl, apiKey, serviceToken, fetchImpl = fetch, timeoutMs = defaultTimeoutMs() } = {}) {
  const root = String(baseUrl).replace(/\/$/, '');

  const signToken = serviceToken?.privateKeyPem ? createServiceTokenSigner(serviceToken) : null;

  async function postJson(path, body, { idempotencyKey, demoScenario, requestId } = {}) {
    const headers = {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    };
    if (signToken) headers.Authorization = `Bearer ${await signToken('payments:write')}`;
    else headers['X-Api-Key'] = apiKey;

    if (demoScenario) {
      headers['X-Demo-Scenario'] = demoScenario;
    }
    if (requestId) headers['X-Request-Id'] = requestId;

    let response;
    try {
      response = await fetchImpl(`${root}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new ApiError(504, 'UPSTREAM_TIMEOUT', 'Payment service did not respond in time');
      }
      throw new ApiError(502, 'UPSTREAM_UNAVAILABLE', 'Payment service is temporarily unavailable');
    }

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const code = payload?.error?.code;
      if (response.status === 409 && code) {
        throw new ApiError(409, code, payload.error.message ?? 'Payment conflict');
      }
      if (response.status === 422 && code) {
        throw new ApiError(422, code, payload.error.message ?? 'Payment rejected');
      }
      if (response.status === 504) {
        throw new ApiError(504, 'UPSTREAM_TIMEOUT', 'Payment service did not respond in time');
      }
      throw new ApiError(502, 'UPSTREAM_UNAVAILABLE', 'Payment service returned an unexpected error');
    }

    return payload?.data ?? payload;
  }

  return {
    createPayment(body, options) {
      return postJson('/api/v1/internal/payments', body, options);
    },
    createRefund(body, options) {
      return postJson('/api/v1/internal/refunds', body, options);
    },
  };
}

export function createNotificationClient({ baseUrl, apiKey, fetchImpl = fetch, timeoutMs = defaultTimeoutMs(), logger } = {}) {
  const root = String(baseUrl).replace(/\/$/, '');

  function buildHeaders(requestId) {
    const headers = { 'Content-Type': 'application/json', 'X-Api-Key': apiKey };
    if (requestId) headers['X-Request-Id'] = requestId;
    return headers;
  }

  return {
    async sendEmailVerification(body, { requestId } = {}) {
      try {
        const response = await fetchImpl(`${root}/api/v1/internal/notifications/email-verification`, {
          method: 'POST',
          headers: buildHeaders(requestId),
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.ok) return;
        logger?.warn({ status: response.status, requestId }, 'Verification email delivery failed');
      } catch {
        logger?.warn({ requestId }, 'Verification email delivery failed');
      }
    },
    async sendBookingConfirmation(body, { requestId } = {}) {
      try {
        const response = await fetchImpl(`${root}/api/v1/internal/notifications/booking-confirmation`, {
          method: 'POST',
          redirect: 'error',
          headers: buildHeaders(requestId),
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.status === 202) {
          const payload = await response.json().catch(() => null);
          if (payload?.data?.status === 'accepted' && typeof payload.data.messageId === 'string' && payload.data.messageId) {
            return { status: 'accepted', messageId: payload.data.messageId };
          }
          return { status: 'retry', code: 'INVALID_NOTIFICATION_RESPONSE' };
        }
        const transient = response.status >= 500 || response.status === 408 || response.status === 429;
        return { status: transient ? 'retry' : 'rejected', code: `NOTIFICATION_HTTP_${response.status}` };
      } catch {
        return { status: 'retry', code: 'NOTIFICATION_UNREACHABLE' };
      }
    },
  };
}