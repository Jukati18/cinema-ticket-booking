/**
 * Scrum 49 query optimization indexes:
 * - pg_trgm GIN index for substring movie title search (ILIKE '%q%')
 * - Composite index for customer booking history sorted by created_at DESC, id DESC
 * - Composite index for showtime filtering by status + movie_id + starts_at
 */
export async function up(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  await knex.raw(
    'CREATE INDEX IF NOT EXISTS movies_title_trgm_idx ON movies USING gin (title gin_trgm_ops)',
  );
  await knex.raw(
    `CREATE INDEX IF NOT EXISTS bookings_user_created_idx
     ON bookings (user_id, created_at DESC, id DESC)
     WHERE user_id IS NOT NULL`,
  );
  await knex.raw(
    'CREATE INDEX IF NOT EXISTS showtimes_status_movie_start_idx ON showtimes (status, movie_id, starts_at)',
  );
}

export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS showtimes_status_movie_start_idx');
  await knex.raw('DROP INDEX IF EXISTS bookings_user_created_idx');
  await knex.raw('DROP INDEX IF EXISTS movies_title_trgm_idx');
}
