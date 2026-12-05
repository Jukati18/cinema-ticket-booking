/** Query-driven indexes (catalog search, showtime filters, seat map, UC22 expiry job). */
export async function up(knex) {
  await knex.raw('CREATE INDEX movies_title_lower_idx ON movies (lower(title))');
  await knex.raw(`CREATE INDEX movies_active_idx ON movies (status) WHERE status = 'active'`);
  await knex.raw('CREATE INDEX showtimes_movie_start_idx ON showtimes (movie_id, starts_at)');
  await knex.raw('CREATE INDEX showtimes_status_start_idx ON showtimes (status, starts_at)');
  await knex.raw('CREATE INDEX showtimes_auditorium_idx ON showtimes (auditorium_id)');
  await knex.raw('CREATE INDEX showtime_seats_hold_idx ON showtime_seats (current_hold_id) WHERE current_hold_id IS NOT NULL');
  await knex.raw('CREATE INDEX showtime_seats_booking_idx ON showtime_seats (current_booking_id) WHERE current_booking_id IS NOT NULL');
  await knex.raw('CREATE INDEX showtime_seats_status_idx ON showtime_seats (showtime_id, status)');
  await knex.raw(`CREATE INDEX seat_holds_active_expiry_idx ON seat_holds (expires_at) WHERE status = 'active'`);
  await knex.raw('CREATE INDEX seat_holds_showtime_idx ON seat_holds (showtime_id)');
  await knex.raw(`CREATE UNIQUE INDEX seat_holds_one_active_per_token_uq ON seat_holds (hold_token_hash) WHERE status = 'active'`);
  await knex.raw('CREATE INDEX bookings_showtime_idx ON bookings (showtime_id)');
  await knex.raw('CREATE INDEX bookings_user_idx ON bookings (user_id) WHERE user_id IS NOT NULL');
  await knex.raw(`CREATE INDEX bookings_pending_due_idx ON bookings (payment_due_at) WHERE status = 'pending_payment'`);
}

export async function down(knex) {
  for (const idx of [
    'bookings_pending_due_idx',
    'bookings_user_idx',
    'bookings_showtime_idx',
    'seat_holds_one_active_per_token_uq',
    'seat_holds_showtime_idx',
    'seat_holds_active_expiry_idx',
    'showtime_seats_status_idx',
    'showtime_seats_booking_idx',
    'showtime_seats_hold_idx',
    'showtimes_auditorium_idx',
    'showtimes_status_start_idx',
    'showtimes_movie_start_idx',
    'movies_active_idx',
    'movies_title_lower_idx',
  ]) {
    await knex.raw(`DROP INDEX IF EXISTS ${idx}`);
  }
}
