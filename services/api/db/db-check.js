import assert from 'node:assert/strict';
import knexFactory from 'knex';
import knexfile from '../knexfile.js';

const env = process.env.NODE_ENV || 'development';
const config = knexfile[env] || knexfile.development;

async function count(knex, table, where = null) {
  const q = knex(table).count('* as c');
  if (where) q.where(where);
  const row = await q.first();
  return Number(row.c);
}

async function main() {
  const knex = knexFactory(config);
  try {
    const cinemas = await count(knex, 'cinemas');
    const auditoriums = await count(knex, 'auditoriums');
    const movies = await count(knex, 'movies');
    const activeMovies = await count(knex, 'movies', { status: 'active' });
    const showtimes = await count(knex, 'showtimes');
    const onSaleShowtimes = await count(knex, 'showtimes', { status: 'on_sale' });
    const showtimeSeats = await count(knex, 'showtime_seats');
    const ticketPrices = await count(knex, 'ticket_prices');
    const combos = await count(knex, 'combos');

    const seatTypes = await knex('seats')
      .select('seat_type')
      .count('* as c')
      .groupBy('seat_type')
      .orderBy('seat_type');

    assert(cinemas >= 4, `Expected >= 4 cinemas, got ${cinemas}`);
    assert(movies >= 10, `Expected >= 10 movies, got ${movies}`);
    assert(onSaleShowtimes > 0, `Expected on_sale showtimes > 0, got ${onSaleShowtimes}`);
    assert.equal(ticketPrices, 9, `Expected 9 ticket_prices, got ${ticketPrices}`);

    const byType = Object.fromEntries(seatTypes.map((r) => [r.seat_type, Number(r.c)]));
    assert(byType.standard > 0, 'Missing standard seats');
    assert(byType.vip > 0, 'Missing vip seats');
    assert(byType.couple > 0, 'Missing couple seats');

    // Every active movie must have at least one on_sale showtime
    const missingShowtimes = await knex('movies as m')
      .leftJoin('showtimes as st', function joinOnSale() {
        this.on('st.movie_id', '=', 'm.id').andOnVal('st.status', '=', 'on_sale');
      })
      .where('m.status', 'active')
      .whereNull('st.id')
      .select('m.id', 'm.title');
    assert.equal(
      missingShowtimes.length,
      0,
      `Active movies missing on_sale showtime: ${missingShowtimes.map((m) => m.title).join(', ')}`,
    );

    // Re-run seed to verify idempotency
    await knex.seed.run();
    assert.equal(await count(knex, 'cinemas'), cinemas, 'Cinemas count changed after re-seed');
    assert.equal(await count(knex, 'movies'), movies, 'Movies count changed after re-seed');

    console.log('[db:check] OK', {
      cinemas,
      auditoriums,
      seatTypes: byType,
      movies,
      activeMovies,
      ticketPrices,
      combos,
      showtimes,
      onSaleShowtimes,
      showtimeSeats,
      users: await count(knex, 'users'),
      bookings: await count(knex, 'bookings'),
      tickets: await count(knex, 'tickets'),
    });
  } finally {
    await knex.destroy();
  }
}

main().catch((err) => {
  console.error('[db:check] FAILED:', err);
  process.exit(1);
});
