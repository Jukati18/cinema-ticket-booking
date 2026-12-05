import { ID, uuid } from '../seed-data/ids.js';
import { cinemas, auditoriums, genres, movies, ticketPrices, combos } from '../seed-data/reference-data.js';
import { seatsOfAuditorium } from '../seed-data/seat-layouts.js';

/**
 * Seed 01: Reference catalog (idempotent).
 * - 4 cinemas, 8 auditoriums, standard/vip/couple seats
 * - 9 genres, 10 movies (9 active + 1 inactive), movie_genres
 * - 9 chain-wide ticket prices (2D/3D/IMAX x standard/vip/couple), 4 combos
 */
export async function seed(knex) {
  await knex('cinemas')
    .insert(cinemas.map((c) => ({ id: c.id, name: c.name, address: c.address, is_active: true })))
    .onConflict('id')
    .merge(['name', 'address', 'is_active']);

  await knex('auditoriums')
    .insert(auditoriums.map((a) => ({ id: a.id, cinema_id: a.cinema_id, name: a.name, is_active: true })))
    .onConflict('id')
    .merge(['cinema_id', 'name', 'is_active']);

  const allSeats = auditoriums.flatMap((aud) =>
    seatsOfAuditorium(aud).map((s) => ({
      id: s.id,
      auditorium_id: s.auditorium_id,
      row_label: s.row_label,
      seat_number: s.seat_number,
      row_position: s.row_position,
      column_position: s.column_position,
      seat_type: s.seat_type,
      capacity: s.capacity,
      is_active: s.is_active,
    })),
  );
  for (let i = 0; i < allSeats.length; i += 200) {
    await knex('seats').insert(allSeats.slice(i, i + 200)).onConflict('id').ignore();
  }

  await knex('genres')
    .insert(genres.map((g) => ({ id: g.id, name: g.name })))
    .onConflict('id')
    .merge(['name']);

  await knex('movies')
    .insert(
      movies.map((m) => ({
        id: ID.movie(m.n),
        title: m.title,
        synopsis: m.synopsis,
        duration_minutes: m.d,
        poster_url: m.poster,
        age_classification: m.age,
        trailer_url: m.trailer,
        status: m.status || 'active',
      })),
    )
    .onConflict('id')
    .merge(['title', 'synopsis', 'duration_minutes', 'poster_url', 'age_classification', 'trailer_url', 'status']);

  const movieGenreRows = movies.flatMap((m) =>
    m.g.map((gn) => ({ movie_id: ID.movie(m.n), genre_id: ID.genre(gn) })),
  );
  await knex('movie_genres').insert(movieGenreRows).onConflict(['movie_id', 'genre_id']).ignore();

  await knex('ticket_prices')
    .insert(
      ticketPrices.map(([format, seat_type, amount]) => ({
        id: uuid(`ticket_price:${format}:${seat_type}`),
        format,
        seat_type,
        amount,
        is_active: true,
      })),
    )
    .onConflict(['format', 'seat_type'])
    .merge(['amount', 'is_active']);

  await knex('combos')
    .insert(
      combos.map((c) => ({
        id: ID.combo(c.n),
        name: c.name,
        description: c.description,
        price: c.price,
        is_active: c.is_active,
      })),
    )
    .onConflict('id')
    .merge(['name', 'description', 'price', 'is_active']);
}
