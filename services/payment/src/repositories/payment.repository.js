import { randomUUID } from 'node:crypto';

// Both repositories expose the same async interface. PaymentService relies on these names to turn
// a unique violation into the right business error.
export const CONSTRAINTS = {
  onePendingPayment: 'payments_one_pending_per_booking_uq',
  oneActiveRefund: 'refunds_one_active_per_payment_uq',
};

const toIso = (value) => new Date(value).toISOString();

function toPayment(row) {
  if (!row) return null;
  return {
    id: row.id,
    bookingId: row.booking_id,
    method: row.method,
    totalAmount: row.total_amount,
    status: row.status,
    createdAt: toIso(row.created_at),
    expiresAt: toIso(row.expires_at),
  };
}

function toRefund(row) {
  if (!row) return null;
  return {
    id: row.id,
    paymentId: row.payment_id,
    totalAmount: row.total_amount,
    reason: row.reason,
    status: row.status,
    createdAt: toIso(row.created_at),
  };
}

export class KnexPaymentRepository {
  constructor(db) {
    this.db = db;
  }

  // Runs work(repository) in one database transaction; any thrown error rolls everything back.
  transaction(work) {
    return this.db.transaction((trx) => work(new KnexPaymentRepository(trx)));
  }

  // Serializes concurrent requests that carry the same Idempotency-Key until the transaction ends.
  // A row lock cannot do this because the row does not exist yet on the first request.
  async lockIdempotencyKey(scope, key) {
    await this.db.raw('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [`${scope}:${key.toLowerCase()}`]);
  }

  async savePayment(payment) {
    const [row] = await this.db('payments')
      .insert({
        id: payment.id,
        booking_id: payment.bookingId,
        method: payment.method,
        total_amount: payment.totalAmount,
        status: payment.status,
        created_at: payment.createdAt,
        expires_at: payment.expiresAt,
        updated_at: payment.createdAt,
      })
      .returning('*');
    return toPayment(row);
  }

  async getPayment(id, { forUpdate = false } = {}) {
    const query = this.db('payments').where({ id });
    if (forUpdate) query.forUpdate();
    return toPayment(await query.first());
  }

  // Compare-and-set: only a pending payment can be settled. Returns null if it was already settled.
  async settlePayment(id, status) {
    const [row] = await this.db('payments')
      .where({ id, status: 'pending' })
      .update({ status, updated_at: this.db.fn.now() })
      .returning('*');
    return toPayment(row);
  }

  async findPendingPaymentByBooking(bookingId) {
    return toPayment(await this.db('payments').where({ booking_id: bookingId, status: 'pending' }).first());
  }

  async saveRefund(refund) {
    const [row] = await this.db('refunds')
      .insert({
        id: refund.id,
        payment_id: refund.paymentId,
        total_amount: refund.totalAmount,
        reason: refund.reason,
        status: refund.status,
        created_at: refund.createdAt,
        updated_at: refund.createdAt,
      })
      .returning('*');
    return toRefund(row);
  }

  async getRefund(id) {
    return toRefund(await this.db('refunds').where({ id }).first());
  }

  async settleRefund(id, status) {
    const [row] = await this.db('refunds')
      .where({ id, status: 'pending' })
      .update({ status, updated_at: this.db.fn.now() })
      .returning('*');
    return toRefund(row);
  }

  // A failed refund may be retried with a new key, so only pending/succeeded refunds block a new one.
  async findActiveRefundByPayment(paymentId) {
    return toRefund(
      await this.db('refunds').where({ payment_id: paymentId }).whereIn('status', ['pending', 'succeeded']).first(),
    );
  }

  async findIdempotent(scope, key) {
    const row = await this.db('payment_idempotency').where({ scope, idempotency_key: key }).first();
    return row ? { fingerprint: row.fingerprint, id: row.resource_id } : null;
  }

  async rememberIdempotent(scope, key, { fingerprint, id }) {
    await this.db('payment_idempotency').insert({
      id: randomUUID(),
      scope,
      idempotency_key: key,
      fingerprint,
      resource_id: id,
    });
  }
}

function uniqueViolation(constraint) {
  return Object.assign(new Error(`duplicate key value violates unique constraint "${constraint}"`), {
    code: '23505',
    constraint,
  });
}

// Used by tests and anywhere a database is not wanted. Data is lost on restart.
export class InMemoryPaymentRepository {
  #payments = new Map();
  #refunds = new Map();
  #idempotency = new Map();
  #queue = Promise.resolve();

  // Transactions run one at a time. There is no rollback, so writes must come after all checks.
  transaction(work) {
    const result = this.#queue.then(() => work(this));
    this.#queue = result.catch(() => {});
    return result;
  }

  // Nothing to do: transaction() already serializes callers.
  async lockIdempotencyKey() {}

  async savePayment(payment) {
    if (payment.status === 'pending' && (await this.findPendingPaymentByBooking(payment.bookingId))) {
      throw uniqueViolation(CONSTRAINTS.onePendingPayment);
    }
    this.#payments.set(payment.id, { ...payment });
    return { ...payment };
  }

  async getPayment(id) {
    const payment = this.#payments.get(id);
    return payment ? { ...payment } : null;
  }

  async settlePayment(id, status) {
    const payment = this.#payments.get(id);
    if (!payment || payment.status !== 'pending') return null;
    payment.status = status;
    return { ...payment };
  }

  async findPendingPaymentByBooking(bookingId) {
    for (const payment of this.#payments.values()) {
      if (payment.bookingId === bookingId && payment.status === 'pending') return { ...payment };
    }
    return null;
  }

  async saveRefund(refund) {
    if (refund.status !== 'failed' && (await this.findActiveRefundByPayment(refund.paymentId))) {
      throw uniqueViolation(CONSTRAINTS.oneActiveRefund);
    }
    this.#refunds.set(refund.id, { ...refund });
    return { ...refund };
  }

  async getRefund(id) {
    const refund = this.#refunds.get(id);
    return refund ? { ...refund } : null;
  }

  async settleRefund(id, status) {
    const refund = this.#refunds.get(id);
    if (!refund || refund.status !== 'pending') return null;
    refund.status = status;
    return { ...refund };
  }

  async findActiveRefundByPayment(paymentId) {
    for (const refund of this.#refunds.values()) {
      if (refund.paymentId === paymentId && refund.status !== 'failed') return { ...refund };
    }
    return null;
  }

  async findIdempotent(scope, key) {
    return this.#idempotency.get(`${scope}:${key}`) ?? null;
  }

  async rememberIdempotent(scope, key, entry) {
    this.#idempotency.set(`${scope}:${key}`, entry);
  }
}

// Alias kept so that existing imports of PaymentRepository keep working.
export { InMemoryPaymentRepository as PaymentRepository };
