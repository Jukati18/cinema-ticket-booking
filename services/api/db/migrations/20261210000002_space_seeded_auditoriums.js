import { auditoriums } from '../seed-data/reference-data.js';
import { seatsOfAuditorium } from '../seed-data/seat-layouts.js';

async function moveSeededSeats(knex, restore = false) {
  for (const auditorium of auditoriums.filter(room => room.n <= 8)) {
    const original = seatsOfAuditorium(auditorium, { originalPositions: true });
    const spaced = seatsOfAuditorium(auditorium, { expanded: false });
    const expected = restore ? spaced : original;
    const current = await knex('seats').where({ auditorium_id: auditorium.id }).forUpdate();
    const byId = new Map(current.map(seat => [seat.id, seat]));
    if (current.length !== expected.length || !expected.every(seat => {
      const saved = byId.get(seat.id);
      return saved?.row_position === seat.row_position && saved.column_position === seat.column_position
        && saved.row_label === seat.row_label && saved.seat_number === seat.seat_number
        && saved.seat_type === seat.seat_type && saved.capacity === seat.capacity;
    })) continue;

    // Shift right from the end of each row, or left from its beginning, to keep coordinates unique.
    const target = [...(restore ? original : spaced)]
      .sort((a, b) => restore ? a.column_position - b.column_position : b.column_position - a.column_position);
    for (const seat of target) {
      if (byId.get(seat.id).column_position !== seat.column_position) {
        await knex('seats').where({ id: seat.id }).update({ column_position: seat.column_position });
      }
    }
  }
}

export const up = knex => moveSeededSeats(knex);
export const down = knex => moveSeededSeats(knex, true);
