import { randomUUID } from 'node:crypto';
import { ApiError } from '../utils/api-error.js';

const defaultSchedule = (fn, ms) => {
  setTimeout(() => {
    Promise.resolve(fn()).catch((error) => console.error('[payment] settlement failed', error.message));
  }, ms).unref();
};

export class PaymentService {
  constructor({ repository, dispatcher, config, schedule = defaultSchedule, now = () => new Date() }) {
    this.repository = repository;
    this.dispatcher = dispatcher;
    this.config = config;
    this.schedule = schedule;
    this.now = now;
  }

  createPayment(input, { idempotencyKey, scenario } = {}) {
    const fingerprint = JSON.stringify([input.bookingId, input.method, input.totalAmount, input.expiresAt]);
    const existing = this.repository.findIdempotent('payment', idempotencyKey);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new ApiError(422, 'IDEMPOTENCY_KEY_CONFLICT', 'Idempotency-Key was already used with a different payload');
      }
      return this.repository.getPayment(existing.id);
    }

    const now = this.now();
    const msUntilExpiry = Date.parse(input.expiresAt) - now.getTime();
    if (msUntilExpiry <= 0) throw new ApiError(409, 'HOLD_EXPIRED', 'Payment expiresAt is already in the past');
    if (this.repository.findPendingPaymentByBooking(input.bookingId)) {
      throw new ApiError(409, 'PAYMENT_IN_PROGRESS', 'A payment transaction for this booking is currently pending');
    }

    const payment = this.repository.savePayment({
      id: randomUUID(),
      bookingId: input.bookingId,
      method: input.method,
      totalAmount: input.totalAmount,
      status: 'pending',
      createdAt: now.toISOString(),
      expiresAt: input.expiresAt,
    });
    this.repository.rememberIdempotent('payment', idempotencyKey, { fingerprint, id: payment.id });

    const delay = this.config.simulationDelayMs;
    const expiresFirst = msUntilExpiry <= delay;
    const outcome = expiresFirst ? 'expired' : this.#outcome(scenario);
    this.schedule(() => this.#settlePayment(payment.id, outcome), expiresFirst ? msUntilExpiry : delay);
    return payment;
  }

  createRefund(input, { idempotencyKey, scenario } = {}) {
    const fingerprint = JSON.stringify([input.paymentId, input.bookingId, input.totalAmount, input.reason]);
    const existing = this.repository.findIdempotent('refund', idempotencyKey);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new ApiError(422, 'IDEMPOTENCY_KEY_CONFLICT', 'Idempotency-Key was already used with different refund parameters');
      }
      return this.repository.getRefund(existing.id);
    }

    const payment = this.repository.getPayment(input.paymentId);
    if (!payment || payment.bookingId !== input.bookingId) throw new ApiError(404, 'NOT_FOUND', 'Requested resource was not found');
    if (payment.status !== 'succeeded') {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Only a succeeded payment can be refunded', [
        { field: 'paymentId', code: 'payment_not_succeeded', message: `Payment status is ${payment.status}` },
      ]);
    }
    if (input.totalAmount !== payment.totalAmount) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Refund must cover 100% of the payment', [
        { field: 'totalAmount', code: 'refund_amount_mismatch', message: `Expected ${payment.totalAmount}` },
      ]);
    }
    if (this.repository.findActiveRefundByPayment(payment.id)) {
      throw new ApiError(409, 'REFUND_ALREADY_COMPLETED', 'Payment has already been refunded 100%');
    }

    const refund = this.repository.saveRefund({
      id: randomUUID(),
      paymentId: payment.id,
      totalAmount: input.totalAmount,
      reason: input.reason,
      status: 'pending',
      createdAt: this.now().toISOString(),
    });
    this.repository.rememberIdempotent('refund', idempotencyKey, { fingerprint, id: refund.id });
    const outcome = this.#outcome(scenario);
    this.schedule(() => this.#settleRefund(refund.id, outcome), this.config.simulationDelayMs);
    return refund;
  }

  #outcome(scenario) {
    return this.config.allowDemoScenarios && scenario === 'failed' ? 'failed' : 'succeeded';
  }

  #event(eventType, { payment, refundId = null, failureCode = null }) {
    return {
      eventId: randomUUID(),
      eventType,
      bookingId: payment.bookingId,
      paymentId: payment.id,
      refundId,
      totalAmount: payment.totalAmount,
      failureCode,
      occurredAt: this.now().toISOString(),
    };
  }

  async #settlePayment(id, outcome) {
    const current = this.repository.getPayment(id);
    if (!current || current.status !== 'pending') return;
    const payment = this.repository.updatePaymentStatus(id, outcome);
    const types = { succeeded: 'payment.succeeded', failed: 'payment.failed', expired: 'payment.expired' };
    await this.dispatcher.send(
      this.#event(types[outcome], { payment, failureCode: outcome === 'failed' ? 'PAYMENT_FAILED' : null }),
    );
  }

  async #settleRefund(id, outcome) {
    const current = this.repository.getRefund(id);
    if (!current || current.status !== 'pending') return;
    const refund = this.repository.updateRefundStatus(id, outcome);
    const payment = this.repository.getPayment(refund.paymentId);
    await this.dispatcher.send(
      this.#event(outcome === 'succeeded' ? 'refund.succeeded' : 'refund.failed', {
        payment,
        refundId: refund.id,
        failureCode: outcome === 'failed' ? 'REFUND_FAILED' : null,
      }),
    );
  }
}