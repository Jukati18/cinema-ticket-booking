import { auditoriums } from '../seed-data/reference-data.js';
import { seatsOfAuditorium } from '../seed-data/seat-layouts.js';

async function moveCoupleRows(knex, restore) {
  for (const auditorium of auditoriums.filter(room => room.n <= 8)) {
    const before = seatsOfAuditorium(auditorium, { rearCouples: restore });
    const after = seatsOfAuditorium(auditorium, { rearCouples: !restore });
    const current = await knex('seats').where({ auditorium_id: auditorium.id }).forUpdate();
    const byId = new Map(current.map(seat => [seat.id, seat]));
    if (current.length !== before.length || !before.every(seat => {
      const saved = byId.get(seat.id);
      return saved?.row_position === seat.row_position && saved.column_position === seat.column_position
        && saved.row_label === seat.row_label && saved.seat_number === seat.seat_number
        && saved.seat_type === seat.seat_type && saved.capacity === seat.capacity;
    })) continue;

    // Park seats beyond both layouts so coordinate changes cannot collide.
    const offset = Math.max(...before.map(seat => seat.row_position), ...after.map(seat => seat.row_position));
    await knex('seats').where({ auditorium_id: auditorium.id }).increment('row_position', offset);
    for (const seat of after) {
      await knex('seats').where({ id: seat.id }).update({
        row_position: seat.row_position,
        column_position: seat.column_position,
      });
    }
  }
}

export const up = knex => moveCoupleRows(knex, false);
export const down = knex => moveCoupleRows(knex, true);
