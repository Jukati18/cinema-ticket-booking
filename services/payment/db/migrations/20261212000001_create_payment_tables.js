/**
 * Payment service schema (database cinema_payment):
 * - payments: one row per payment attempt; at most one pending attempt per booking
 * - refunds: at most one pending or succeeded refund per payment (a failed one can be retried)
 * - payment_idempotency: Idempotency-Key store for both payment and refund requests
 * booking_id refers to a booking in cinema_core, so it has no foreign key here.
 */
export async function up(knex) {
  const uuidPk = (t) => t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
  const timestampColumn = (t, name) => t.timestamp(name, { useTz: true }).notNullable().defaultTo(knex.fn.now());

  await knex.schema.createTable('payments', (t) => {
    uuidPk(t);
    t.uuid('booking_id').notNullable();
    t.text('method').notNullable();
    t.integer('total_amount').notNullable();
    t.text('status').notNullable().defaultTo('pending');
    timestampColumn(t, 'created_at');
    t.timestamp('expires_at', { useTz: true }).notNullable();
    timestampColumn(t, 'updated_at');
    t.index(['booking_id'], 'payments_booking_idx');
  });
  await knex.raw(`
    ALTER TABLE payments
      ADD CONSTRAINT payments_method_chk CHECK (method IN ('mock_card', 'mock_wallet')),
      ADD CONSTRAINT payments_amount_chk CHECK (total_amount >= 1),
      ADD CONSTRAINT payments_status_chk CHECK (status IN ('pending', 'succeeded', 'failed', 'expired')),
      ADD CONSTRAINT payments_time_chk CHECK (expires_at > created_at)
  `);
  await knex.raw(`CREATE UNIQUE INDEX payments_one_pending_per_booking_uq ON payments (booking_id) WHERE status = 'pending'`);

  await knex.schema.createTable('refunds', (t) => {
    uuidPk(t);
    t.uuid('payment_id').notNullable().references('id').inTable('payments').onDelete('RESTRICT');
    t.integer('total_amount').notNullable();
    t.text('reason').notNullable();
    t.text('status').notNullable().defaultTo('pending');
    timestampColumn(t, 'created_at');
    timestampColumn(t, 'updated_at');
    t.index(['payment_id'], 'refunds_payment_idx');
  });
  await knex.raw(`
    ALTER TABLE refunds
      ADD CONSTRAINT refunds_amount_chk CHECK (total_amount >= 1),
      ADD CONSTRAINT refunds_reason_chk CHECK (reason IN ('booking_cancelled', 'payment_expired')),
      ADD CONSTRAINT refunds_status_chk CHECK (status IN ('pending', 'succeeded', 'failed'))
  `);
  await knex.raw(
    `CREATE UNIQUE INDEX refunds_one_active_per_payment_uq ON refunds (payment_id) WHERE status IN ('pending', 'succeeded')`,
  );

  await knex.schema.createTable('payment_idempotency', (t) => {
    uuidPk(t);
    t.text('scope').notNullable();
    t.uuid('idempotency_key').notNullable();
    t.text('fingerprint').notNullable();
    // Points to payments.id or refunds.id depending on scope.
    t.uuid('resource_id').notNullable();
    timestampColumn(t, 'created_at');
    t.unique(['scope', 'idempotency_key'], { indexName: 'payment_idempotency_scope_key_uq' });
  });
  await knex.raw(`
    ALTER TABLE payment_idempotency
      ADD CONSTRAINT payment_idempotency_scope_chk CHECK (scope IN ('payment', 'refund'))
  `);
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('payment_idempotency');
  await knex.schema.dropTableIfExists('refunds');
  await knex.schema.dropTableIfExists('payments');
}
