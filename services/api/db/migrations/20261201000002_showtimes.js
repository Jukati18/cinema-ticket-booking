/**
 * Showtimes & per-showtime seat states.
 * - btree_gist exclusion constraint prevents overlapping showtimes in the same auditorium.
 * - showtime_seats FKs to seat_holds/bookings are attached in the booking migration.
 */
export async function up(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS btree_gist');

  await knex.schema.createTable('showtimes', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('movie_id').notNullable().references('id').inTable('movies').onDelete('RESTRICT');
    t.uuid('auditorium_id').notNullable().references('id').inTable('auditoriums').onDelete('RESTRICT');
    t.text('format').notNullable();
    t.timestamp('starts_at', { useTz: true }).notNullable();
    t.timestamp('ends_at', { useTz: true }).notNullable();
    t.text('status').notNullable().defaultTo('scheduled');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw(`
    ALTER TABLE showtimes
      ADD CONSTRAINT showtimes_format_chk CHECK (format IN ('2D', '3D', 'IMAX')),
      ADD CONSTRAINT showtimes_status_chk CHECK (status IN ('scheduled', 'on_sale', 'closed', 'started', 'completed')),
      ADD CONSTRAINT showtimes_time_chk CHECK (ends_at > starts_at),
      ADD CONSTRAINT showtimes_no_overlap
        EXCLUDE USING gist (auditorium_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
  `);

  await knex.schema.createTable('showtime_seats', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('showtime_id').notNullable().references('id').inTable('showtimes').onDelete('CASCADE');
    t.uuid('seat_id').notNullable().references('id').inTable('seats').onDelete('RESTRICT');
    t.text('status').notNullable().defaultTo('available');
    t.uuid('current_hold_id').nullable();
    t.uuid('current_booking_id').nullable();
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['showtime_id', 'seat_id']);
  });
  await knex.raw(`
    ALTER TABLE showtime_seats
      ADD CONSTRAINT showtime_seats_status_chk CHECK (status IN ('available', 'held', 'booked')),
      ADD CONSTRAINT showtime_seats_state_chk CHECK (
        (status = 'available' AND current_hold_id IS NULL     AND current_booking_id IS NULL) OR
        (status = 'held'      AND current_hold_id IS NOT NULL AND current_booking_id IS NULL) OR
        (status = 'booked'    AND current_hold_id IS NULL     AND current_booking_id IS NOT NULL)
      )
  `);
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('showtime_seats');
  await knex.schema.dropTableIfExists('showtimes');
}
