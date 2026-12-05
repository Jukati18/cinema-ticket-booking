// In-memory store. Replace with Knex on the cinema_payment database (payments, refunds, payment_events).
export class PaymentRepository {
  #payments = new Map();
  #refunds = new Map();
  #idempotency = new Map();

  savePayment(payment) {
    this.#payments.set(payment.id, { ...payment });
    return { ...payment };
  }

  getPayment(id) {
    const payment = this.#payments.get(id);
    return payment ? { ...payment } : null;
  }

  updatePaymentStatus(id, status) {
    const payment = this.#payments.get(id);
    payment.status = status;
    return { ...payment };
  }

  findPendingPaymentByBooking(bookingId) {
    for (const payment of this.#payments.values()) {
      if (payment.bookingId === bookingId && payment.status === 'pending') return { ...payment };
    }
    return null;
  }

  saveRefund(refund) {
    this.#refunds.set(refund.id, { ...refund });
    return { ...refund };
  }

  getRefund(id) {
    const refund = this.#refunds.get(id);
    return refund ? { ...refund } : null;
  }

  updateRefundStatus(id, status) {
    const refund = this.#refunds.get(id);
    refund.status = status;
    return { ...refund };
  }

  // A failed refund may be retried with a new key, so only pending/succeeded refunds block a new one.
  findActiveRefundByPayment(paymentId) {
    for (const refund of this.#refunds.values()) {
      if (refund.paymentId === paymentId && refund.status !== 'failed') return { ...refund };
    }
    return null;
  }

  findIdempotent(scope, key) {
    return this.#idempotency.get(`${scope}:${key}`) ?? null;
  }

  rememberIdempotent(scope, key, entry) {
    this.#idempotency.set(`${scope}:${key}`, entry);
  }
}