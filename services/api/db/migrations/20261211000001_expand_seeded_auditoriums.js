import { uuid } from '../seed-data/ids.js';
import { auditoriums } from '../seed-data/reference-data.js';
import { seatsOfAuditorium } from '../seed-data/seat-layouts.js';

async function resizeAuditoriums(knex, restore) {
  for (const auditorium of auditoriums.filter(room => room.n <= 8)) {
    const base = seatsOfAuditorium(auditorium, { expanded: false });
    const expanded = seatsOfAuditorium(auditorium, { rearCouples: false });
    const expected = restore ? expanded : base;
    const current = await knex('seats').where({ auditorium_id: auditorium.id }).forUpdate();
    const byId = new Map(current.map(seat => [seat.id, seat]));
    if (current.length !== expected.length || !expected.every(seat => {
      const saved = byId.get(seat.id);
      return saved?.row_position === seat.row_position && saved.column_position === seat.column_position
        && saved.row_label === seat.row_label && saved.seat_number === seat.seat_number
        && saved.seat_type === seat.seat_type && saved.capacity === seat.capacity;
    })) continue;

    const added = expanded.slice(base.length);
    if (restore) {
      const ids = added.map(seat => seat.id);
      await knex('showtime_seats').whereIn('seat_id', ids).where({ status: 'available' }).delete();
      await knex('seats').whereIn('id', ids).delete();
    }

    const target = (restore ? base : expanded.slice(0, base.length))
      .sort((a, b) => restore ? a.column_position - b.column_position : b.column_position - a.column_position);
    for (const seat of target) {
      await knex('seats').where({ id: seat.id }).update({ column_position: seat.column_position });
    }

    if (!restore) {
      await knex('seats').insert(added.map(seat => ({
        id: seat.id,
        auditorium_id: seat.auditorium_id,
        row_label: seat.row_label,
        seat_number: seat.seat_number,
        row_position: seat.row_position,
        column_position: seat.column_position,
        seat_type: seat.seat_type,
        capacity: seat.capacity,
        is_active: seat.is_active,
      })));
      const showtimes = await knex('showtimes').where({ auditorium_id: auditorium.id })
        .where('starts_at', '>', knex.fn.now()).pluck('id');
      for (const showtimeId of showtimes) {
        await knex('showtime_seats').insert(added.map(seat => ({
          id: uuid(`showtime_seat:${showtimeId}:${seat.id}`),
          showtime_id: showtimeId,
          seat_id: seat.id,
          status: 'available',
        }))).onConflict(['showtime_id', 'seat_id']).ignore();
      }
    }
  }
}

export const up = knex => resizeAuditoriums(knex, false);
export const down = knex => resizeAuditoriums(knex, true);
