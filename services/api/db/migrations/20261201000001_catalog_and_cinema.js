/**
 * Catalog & Cinema schema:
 * - cinemas, auditoriums, seats (with is_active for out-of-service seats)
 * - genres, movies (with nullable age_classification & trailer_url), movie_genres
 * - ticket_prices (chain-wide per format + seat_type), combos (chain-wide)
 */
export async function up(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pgcrypto');
  const uuidPk = (t) => t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
  const timestamps = (t) => {
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  };

  await knex.schema.createTable('cinemas', (t) => {
    uuidPk(t);
    t.text('name').notNullable();
    t.text('address').notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    timestamps(t);
  });

  await knex.schema.createTable('auditoriums', (t) => {
    uuidPk(t);
    t.uuid('cinema_id').notNullable().references('id').inTable('cinemas').onDelete('RESTRICT');
    t.text('name').notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    timestamps(t);
    t.unique(['cinema_id', 'name']);
  });

  await knex.schema.createTable('seats', (t) => {
    uuidPk(t);
    t.uuid('auditorium_id').notNullable().references('id').inTable('auditoriums').onDelete('CASCADE');
    t.string('row_label', 3).notNullable();
    t.string('seat_number', 3).notNullable();
    t.integer('row_position').notNullable();
    t.integer('column_position').notNullable();
    t.text('seat_type').notNullable();
    t.smallint('capacity').notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    timestamps(t);
    t.unique(['auditorium_id', 'row_label', 'seat_number']);
    t.unique(['auditorium_id', 'row_position', 'column_position']);
  });
  await knex.raw(`
    ALTER TABLE seats
      ADD CONSTRAINT seats_type_chk CHECK (seat_type IN ('standard', 'vip', 'couple')),
      ADD CONSTRAINT seats_capacity_chk CHECK (capacity = CASE WHEN seat_type = 'couple' THEN 2 ELSE 1 END),
      ADD CONSTRAINT seats_position_chk CHECK (row_position >= 1 AND column_position >= 1)
  `);

  await knex.schema.createTable('genres', (t) => {
    uuidPk(t);
    t.text('name').notNullable().unique();
    timestamps(t);
  });

  await knex.schema.createTable('movies', (t) => {
    uuidPk(t);
    t.text('title').notNullable();
    t.text('synopsis').notNullable().defaultTo('');
    t.integer('duration_minutes').notNullable();
    t.text('poster_url').nullable();
    t.text('age_classification').nullable();
    t.text('trailer_url').nullable();
    t.text('status').notNullable().defaultTo('active');
    timestamps(t);
  });
  await knex.raw(`
    ALTER TABLE movies
      ADD CONSTRAINT movies_duration_chk CHECK (duration_minutes > 0),
      ADD CONSTRAINT movies_status_chk CHECK (status IN ('active', 'inactive'))
  `);

  await knex.schema.createTable('movie_genres', (t) => {
    t.uuid('movie_id').notNullable().references('id').inTable('movies').onDelete('CASCADE');
    t.uuid('genre_id').notNullable().references('id').inTable('genres').onDelete('RESTRICT');
    t.primary(['movie_id', 'genre_id']);
  });

  await knex.schema.createTable('ticket_prices', (t) => {
    uuidPk(t);
    t.text('format').notNullable();
    t.text('seat_type').notNullable();
    t.integer('amount').notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    timestamps(t);
    t.unique(['format', 'seat_type']);
  });
  await knex.raw(`
    ALTER TABLE ticket_prices
      ADD CONSTRAINT ticket_prices_format_chk CHECK (format IN ('2D', '3D', 'IMAX')),
      ADD CONSTRAINT ticket_prices_type_chk CHECK (seat_type IN ('standard', 'vip', 'couple')),
      ADD CONSTRAINT ticket_prices_amount_chk CHECK (amount >= 0)
  `);

  await knex.schema.createTable('combos', (t) => {
    uuidPk(t);
    t.text('name').notNullable();
    t.text('description').notNullable().defaultTo('');
    t.integer('price').notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    timestamps(t);
  });
  await knex.raw('ALTER TABLE combos ADD CONSTRAINT combos_price_chk CHECK (price >= 0)');
}

export async function down(knex) {
  for (const table of [
    'combos',
    'ticket_prices',
    'movie_genres',
    'movies',
    'genres',
    'seats',
    'auditoriums',
    'cinemas',
  ]) {
    await knex.schema.dropTableIfExists(table);
  }
}
