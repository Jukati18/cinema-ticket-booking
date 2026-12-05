import { uuid } from '../seed-data/ids.js';
import { auditoriums } from '../seed-data/reference-data.js';
import { seatsOfAuditorium } from '../seed-data/seat-layouts.js';
import { planShowtimes } from '../seed-data/showtime-plan.js';

/**
 * Seed 02: Showtimes and showtime_seats (idempotent).
 * Creates showtimes from yesterday (-1) through SEED_DAYS_AHEAD (default 7).
 */
export async function seed(knex) {
  const daysAhead = Math.max(1, Number(process.env.SEED_DAYS_AHEAD || 7));
  const planned = planShowtimes(Date.now(), daysAhead);

  const showtimeRows = planned.map((st) => ({
    id: st.id,
    movie_id: st.movie_id,
    auditorium_id: st.auditorium_id,
    format: st.format,
    starts_at: st.starts_at,
    ends_at: st.ends_at,
    status: st.status,
  }));

  for (let i = 0; i < showtimeRows.length; i += 200) {
    await knex('showtimes').insert(showtimeRows.slice(i, i + 200)).onConflict('id').ignore();
  }

  const seatsByAud = new Map(auditoriums.map((a) => [a.id, seatsOfAuditorium(a)]));
  const ssRows = [];
  for (const st of planned) {
    const seats = seatsByAud.get(st.auditorium_id) || [];
    for (const seat of seats) {
      ssRows.push({
        id: uuid(`showtime_seat:${st.id}:${seat.id}`),
        showtime_id: st.id,
        seat_id: seat.id,
        status: 'available',
        current_hold_id: null,
        current_booking_id: null,
      });
    }
  }

  for (let i = 0; i < ssRows.length; i += 500) {
    await knex('showtime_seats')
      .insert(ssRows.slice(i, i + 500))
      .onConflict(['showtime_id', 'seat_id'])
      .ignore();
  }
}
