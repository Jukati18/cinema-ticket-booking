/**
 * Booking lifecycle tables (booking-state-machine.md v1.0):
 * - seat_holds, bookings, booking_seats, booking_combos, tickets
 * - payment_events (webhook replay protection, event_id PK)
 * - idempotency_keys (Idempotency-Key header store, TTL 24h)
 * Note: payments and refunds live in cinema_payment (Payment service DB).
 */
export async function up(knex) {
  const now = knex.fn.now();

  await knex.schema.createTable('seat_holds', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('showtime_id').notNullable().references('id').inTable('showtimes').onDelete('RESTRICT');
    t.uuid('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.specificType('hold_token_hash', 'char(64)').notNullable();
    t.text('status').notNullable().defaultTo('active');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(now);
    t.timestamp('expires_at', { useTz: true }).notNullable();
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(now);
  });
  await knex.raw(`
    ALTER TABLE seat_holds
      ADD CONSTRAINT seat_holds_status_chk CHECK (status IN ('active', 'consumed', 'expired', 'released')),
      ADD CONSTRAINT seat_holds_time_chk CHECK (expires_at > created_at),
      ADD CONSTRAINT seat_holds_token_chk CHECK (hold_token_hash ~ '^[a-f0-9]{64}$')
  `);

  await knex.schema.createTable('bookings', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('seat_hold_id').notNullable().unique().references('id').inTable('seat_holds').onDelete('RESTRICT');
    t.specificType('booking_code', 'char(8)').notNullable().unique();
    t.uuid('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.uuid('showtime_id').notNullable().references('id').inTable('showtimes').onDelete('RESTRICT');
    t.text('contact_name').notNullable();
    t.text('contact_email').notNullable();
    t.text('contact_phone').notNullable();
    t.text('status').notNullable().defaultTo('pending_payment');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(now);
    t.timestamp('payment_due_at', { useTz: true }).notNullable();
    t.uuid('payment_id').nullable();
    t.timestamp('paid_at', { useTz: true }).nullable();
    t.timestamp('cancelled_at', { useTz: true }).nullable();
    t.integer('seats_amount').notNullable();
    t.integer('combos_amount').notNullable().defaultTo(0);
    t.integer('total_amount').notNullable();
    t.text('refund_status').notNullable().defaultTo('none');
    t.integer('refunded_amount').notNullable().defaultTo(0);
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(now);
  });
  await knex.raw(`
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_status_chk CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired')),
      ADD CONSTRAINT bookings_refund_status_chk CHECK (refund_status IN ('none', 'pending', 'succeeded', 'failed')),
      ADD CONSTRAINT bookings_code_chk CHECK (booking_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
      ADD CONSTRAINT bookings_phone_chk CHECK (contact_phone ~ '^0[0-9]{9,10}$'),
      ADD CONSTRAINT bookings_amount_chk CHECK (
        seats_amount >= 0 AND combos_amount >= 0 AND total_amount = seats_amount + combos_amount
      ),
      ADD CONSTRAINT bookings_refunded_chk CHECK (refunded_amount >= 0 AND refunded_amount <= total_amount),
      ADD CONSTRAINT bookings_confirmed_chk CHECK (status <> 'confirmed' OR paid_at IS NOT NULL),
      ADD CONSTRAINT bookings_cancelled_chk CHECK (status <> 'cancelled' OR cancelled_at IS NOT NULL)
  `);
  await knex.raw('CREATE INDEX bookings_contact_email_lower_idx ON bookings (lower(contact_email))');

  await knex.schema.createTable('booking_seats', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('booking_id').notNullable().references('id').inTable('bookings').onDelete('CASCADE');
    t.uuid('showtime_seat_id').notNullable().references('id').inTable('showtime_seats').onDelete('RESTRICT');
    t.integer('unit_price').notNullable();
    t.unique(['booking_id', 'showtime_seat_id']);
    t.index(['showtime_seat_id']);
  });
  await knex.raw('ALTER TABLE booking_seats ADD CONSTRAINT booking_seats_price_chk CHECK (unit_price >= 0)');

  await knex.schema.createTable('booking_combos', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('booking_id').notNullable().references('id').inTable('bookings').onDelete('CASCADE');
    t.uuid('combo_id').notNullable().references('id').inTable('combos').onDelete('RESTRICT');
    t.integer('quantity').notNullable();
    t.integer('unit_price').notNullable();
    t.unique(['booking_id', 'combo_id']);
  });
  await knex.raw(`
    ALTER TABLE booking_combos
      ADD CONSTRAINT booking_combos_qty_chk CHECK (quantity BETWEEN 1 AND 10),
      ADD CONSTRAINT booking_combos_price_chk CHECK (unit_price >= 0)
  `);

  await knex.schema.createTable('tickets', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('booking_seat_id').notNullable().unique().references('id').inTable('booking_seats').onDelete('CASCADE');
    t.text('qr_token').notNullable().unique();
    t.text('status').notNullable().defaultTo('issued');
    t.timestamp('issued_at', { useTz: true }).notNullable().defaultTo(now);
    t.timestamp('checked_in_at', { useTz: true }).nullable();
    t.uuid('checked_in_by').nullable().references('id').inTable('users').onDelete('SET NULL');
  });
  await knex.raw(`
    ALTER TABLE tickets
      ADD CONSTRAINT tickets_status_chk CHECK (status IN ('issued', 'used', 'cancelled')),
      ADD CONSTRAINT tickets_checkin_chk CHECK (status <> 'used' OR checked_in_at IS NOT NULL)
  `);

  await knex.schema.createTable('payment_events', (t) => {
    t.uuid('event_id').primary();
    t.uuid('booking_id').nullable().references('id').inTable('bookings').onDelete('SET NULL');
    t.uuid('payment_id').nullable();
    t.uuid('refund_id').nullable();
    t.text('event_type').notNullable();
    t.integer('amount').notNullable();
    t.timestamp('occurred_at', { useTz: true }).notNullable();
    t.timestamp('processed_at', { useTz: true }).notNullable().defaultTo(now);
    t.index(['booking_id']);
  });
  await knex.raw(`
    ALTER TABLE payment_events
      ADD CONSTRAINT payment_events_type_chk CHECK (event_type IN
        ('payment.succeeded', 'payment.failed', 'payment.expired', 'refund.succeeded', 'refund.failed')),
      ADD CONSTRAINT payment_events_amount_chk CHECK (amount >= 0)
  `);

  await knex.schema.createTable('idempotency_keys', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('owner').notNullable();
    t.text('endpoint').notNullable();
    t.text('key').notNullable();
    t.specificType('request_hash', 'char(64)').notNullable();
    t.integer('response_status').nullable();
    t.jsonb('response_body').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(now);
    t.timestamp('expires_at', { useTz: true }).notNullable();
    t.unique(['owner', 'endpoint', 'key']);
    t.index(['expires_at']);
  });

  await knex.raw(`
    ALTER TABLE showtime_seats
      ADD CONSTRAINT showtime_seats_hold_fk    FOREIGN KEY (current_hold_id)    REFERENCES seat_holds(id) ON DELETE SET NULL,
      ADD CONSTRAINT showtime_seats_booking_fk FOREIGN KEY (current_booking_id) REFERENCES bookings(id)   ON DELETE SET NULL
  `);
}

export async function down(knex) {
  await knex.raw('ALTER TABLE showtime_seats DROP CONSTRAINT IF EXISTS showtime_seats_hold_fk');
  await knex.raw('ALTER TABLE showtime_seats DROP CONSTRAINT IF EXISTS showtime_seats_booking_fk');
  for (const table of [
    'idempotency_keys',
    'payment_events',
    'tickets',
    'booking_combos',
    'booking_seats',
    'bookings',
    'seat_holds',
  ]) {
    await knex.schema.dropTableIfExists(table);
  }
}
