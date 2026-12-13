import { randomUUID } from 'node:crypto';
import { CONSTRAINTS } from '../repositories/payment.repository.js';
import { ApiError } from '../utils/api-error.js';
import { logger as defaultLogger } from '../utils/logger.js';

const defaultSchedule = (fn, ms) => {
  setTimeout(() => {
    Promise.resolve(fn()).catch((error) => defaultLogger.error({ err: error }, 'Scheduled payment task failed'));
  }, ms).unref();
};

const paymentInProgress = () =>
  new ApiError(409, 'PAYMENT_IN_PROGRESS', 'A payment transaction for this booking is currently pending');

const alreadyRefunded = () => new ApiError(409, 'REFUND_ALREADY_COMPLETED', 'Payment has already been refunded 100%');

const isViolationOf = (error, constraint) => error?.code === '23505' && error.constraint === constraint;

export class PaymentService {
  constructor({ repository, dispatcher, config, schedule = defaultSchedule, now = () => new Date(), logger = defaultLogger }) {
    this.repository = repository;
    this.dispatcher = dispatcher;
    this.config = config;
    this.schedule = schedule;
    this.now = now;
    this.logger = logger;
  }

  async createPayment(input, { idempotencyKey, scenario, requestId } = {}) {
    const fingerprint = JSON.stringify([input.bookingId, input.method, input.totalAmount, input.expiresAt]);
    let result;
    try {
      result = await this.repository.transaction(async (repository) => {
        await repository.lockIdempotencyKey('payment', idempotencyKey);
        const existing = await repository.findIdempotent('payment', idempotencyKey);
        if (existing) {
          if (existing.fingerprint !== fingerprint) {
            throw new ApiError(422, 'IDEMPOTENCY_KEY_CONFLICT', 'Idempotency-Key was already used with a different payload');
          }
          return { payment: await repository.getPayment(existing.id), replayed: true };
        }

        const now = this.now();
        const msUntilExpiry = Date.parse(input.expiresAt) - now.getTime();
        if (msUntilExpiry <= 0) throw new ApiError(409, 'HOLD_EXPIRED', 'Payment expiresAt is already in the past');
        if (await repository.findPendingPaymentByBooking(input.bookingId)) throw paymentInProgress();

        const payment = await repository.savePayment({
          id: randomUUID(),
          bookingId: input.bookingId,
          method: input.method,
          totalAmount: input.totalAmount,
          status: 'pending',
          createdAt: now.toISOString(),
          expiresAt: input.expiresAt,
        });
        await repository.rememberIdempotent('payment', idempotencyKey, { fingerprint, id: payment.id });
        return { payment, replayed: false, msUntilExpiry };
      });
    } catch (error) {
      // Two requests with different keys can both pass the check above; the unique index stops the second.
      if (isViolationOf(error, CONSTRAINTS.onePendingPayment)) throw paymentInProgress();
      throw error;
    }

    const { payment, replayed, msUntilExpiry } = result;
    if (replayed) return payment;

    // Scheduled only after the commit, so the settlement can always read the row.
    const delay = this.config.simulationDelayMs;
    const expiresFirst = msUntilExpiry <= delay;
    const outcome = expiresFirst ? 'expired' : this.#outcome(scenario);
    this.schedule(() => this.#settlePayment(payment.id, outcome, requestId), expiresFirst ? msUntilExpiry : delay);
    return payment;
  }

  async createRefund(input, { idempotencyKey, scenario, requestId } = {}) {
    const fingerprint = JSON.stringify([input.paymentId, input.bookingId, input.totalAmount, input.reason]);
    let result;
    try {
      result = await this.repository.transaction(async (repository) => {
        await repository.lockIdempotencyKey('refund', idempotencyKey);
        const existing = await repository.findIdempotent('refund', idempotencyKey);
        if (existing) {
          if (existing.fingerprint !== fingerprint) {
            throw new ApiError(422, 'IDEMPOTENCY_KEY_CONFLICT', 'Idempotency-Key was already used with different refund parameters');
          }
          return { refund: await repository.getRefund(existing.id), replayed: true };
        }

        // The row lock makes concurrent refunds of the same payment wait for each other.
        const payment = await repository.getPayment(input.paymentId, { forUpdate: true });
        if (!payment || payment.bookingId.toLowerCase() !== input.bookingId.toLowerCase()) {
          throw new ApiError(404, 'NOT_FOUND', 'Requested resource was not found');
        }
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
        if (await repository.findActiveRefundByPayment(payment.id)) throw alreadyRefunded();

        const refund = await repository.saveRefund({
          id: randomUUID(),
          paymentId: payment.id,
          totalAmount: input.totalAmount,
          reason: input.reason,
          status: 'pending',
          createdAt: this.now().toISOString(),
        });
        await repository.rememberIdempotent('refund', idempotencyKey, { fingerprint, id: refund.id });
        return { refund, replayed: false };
      });
    } catch (error) {
      if (isViolationOf(error, CONSTRAINTS.oneActiveRefund)) throw alreadyRefunded();
      throw error;
    }

    const { refund, replayed } = result;
    if (replayed) return refund;

    const outcome = this.#outcome(scenario);
    this.schedule(() => this.#settleRefund(refund.id, outcome, requestId), this.config.simulationDelayMs);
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

  async #settlePayment(id, outcome, requestId) {
    try {
      const payment = await this.repository.settlePayment(id, outcome);
      if (!payment) return;
      const types = { succeeded: 'payment.succeeded', failed: 'payment.failed', expired: 'payment.expired' };
      await this.dispatcher.send(
        this.#event(types[outcome], { payment, failureCode: outcome === 'failed' ? 'PAYMENT_FAILED' : null }),
        { requestId },
      );
    } catch (error) {
      this.logger.error({ err: error, requestId, paymentId: id }, 'Payment settlement failed');
    }
  }

  async #settleRefund(id, outcome, requestId) {
    try {
      const refund = await this.repository.settleRefund(id, outcome);
      if (!refund) return;
      const payment = await this.repository.getPayment(refund.paymentId);
      await this.dispatcher.send(
        this.#event(outcome === 'succeeded' ? 'refund.succeeded' : 'refund.failed', {
          payment,
          refundId: refund.id,
          failureCode: outcome === 'failed' ? 'REFUND_FAILED' : null,
        }),
        { requestId },
      );
    } catch (error) {
      this.logger.error({ err: error, requestId, refundId: id }, 'Refund settlement failed');
    }
  }
}
