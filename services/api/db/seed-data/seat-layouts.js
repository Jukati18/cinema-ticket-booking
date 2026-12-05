import { uuid } from './ids.js';

/**
 * Auditorium seat layouts:
 * - small  (ERD room): A 4 standard / B 4 vip / C 2 couple          -> 10 physical seats (12 capacity)
 * - medium: A,B 6 standard / C 6 vip / D 3 couple                   -> 21 physical seats (24 capacity)
 * - large : A,B 8 standard / C,D 8 vip / E 4 couple                 -> 36 physical seats (44 capacity)
 */
export const LAYOUTS = {
  small: { cols: 4, rows: [['A', 'standard'], ['B', 'vip'], ['C', 'couple']] },
  medium: { cols: 6, rows: [['A', 'standard'], ['B', 'standard'], ['C', 'vip'], ['D', 'couple']] },
  large: { cols: 8, rows: [['A', 'standard'], ['B', 'standard'], ['C', 'vip'], ['D', 'vip'], ['E', 'couple']] },
};

const pad2 = (n) => String(n).padStart(2, '0');

export function buildLayout(layoutName) {
  const { cols, rows } = LAYOUTS[layoutName];
  const seats = [];
  rows.forEach(([label, type], rowIdx) => {
    if (type === 'couple') {
      let num = 1;
      for (let c = 1; c <= cols; c += 2) {
        seats.push({
          row_label: label,
          seat_number: pad2(num++),
          row_position: rowIdx + 1,
          column_position: c,
          seat_type: 'couple',
          capacity: 2,
        });
      }
    } else {
      for (let c = 1; c <= cols; c++) {
        seats.push({
          row_label: label,
          seat_number: pad2(c),
          row_position: rowIdx + 1,
          column_position: c,
          seat_type: type,
          capacity: 1,
        });
      }
    }
  });
  return seats;
}

/**
 * Seats of an auditorium with deterministic UUIDs.
 * Auditorium #1 uses the readable IDs from openapi-guest-booking-v1.yaml (e1a00000-...-0001..0010).
 * One corner seat in Auditorium #2 (A08) is marked inactive to demo out-of-service seats (UC03-Q11).
 */
export function seatsOfAuditorium(aud) {
  return buildLayout(aud.layout).map((s, i) => {
    const label = `${s.row_label}${s.seat_number}`;
    return {
      ...s,
      id:
        aud.n === 1
          ? `e1a00000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`
          : uuid(`seat:${aud.id}:${label}`),
      auditorium_id: aud.id,
      is_active: !(aud.n === 2 && label === 'A08'),
      label,
    };
  });
}
