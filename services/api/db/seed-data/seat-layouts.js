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

// Each block specifies its starting column, seat count and optional default type.
// Columns between blocks are aisles. The VIP range applies to single seats only.
const zonedLayouts = {
  premiere: [
    [[3, 5], [9, 6]],
    [[2, 6], [9, 6]],
    [[2, 6], [9, 7]],
    [[1, 7], [9, 7]],
    [[1, 7], [9, 7]],
    [[1, 7], [9, 7]],
    [[2, 6], [9, 6]],
    [[2, 6], [9, 5]],
    [[2, 3, 'couple'], [9, 3, 'couple']],
  ],
  studio: [
    [[2, 3], [6, 3]],
    [[1, 4], [6, 4]],
    [[1, 4], [6, 4]],
    [[1, 4], [6, 4]],
    [[2, 1, 'couple'], [6, 2, 'couple']],
  ],
};

function buildZonedLayout(rows) {
  return rows.flatMap((blocks, row) => {
    const label = String.fromCharCode(65 + row);
    let number = 1;
    return blocks.flatMap(([start, count, defaultType = 'standard']) => {
      const capacity = defaultType === 'couple' ? 2 : 1;
      return Array.from({ length: count }, (_, index) => {
        const column = start + index * capacity;
        const vip = defaultType === 'standard' && row >= 2 && row < rows.length - 1 && column >= 4 && column <= 11;
        return {
          row_label: label,
          seat_number: pad2(number++),
          row_position: row + 1,
          column_position: column,
          seat_type: vip ? 'vip' : defaultType,
          capacity,
        };
      });
    });
  });
}

export function buildLayout(layoutName) {
  if (zonedLayouts[layoutName]) return buildZonedLayout(zonedLayouts[layoutName]);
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
export function seatsOfAuditorium(aud, { originalPositions = false, expanded = true, rearCouples = true } = {}) {
  const base = baseSeatsOfAuditorium(aud, originalPositions);
  if (originalPositions || !expanded || aud.n > 8) return base;

  const halfWidth = 6;
  const offset = halfWidth - LAYOUTS[aud.layout].cols / 2;
  const existingRows = LAYOUTS[aud.layout].rows.length;
  const extraRows = ['standard', 'standard', 'vip', 'vip', 'couple'];
  const extra = extraRows.flatMap((seat_type, index) => {
    const row_position = existingRows + index + 1;
    const row_label = String.fromCharCode(64 + row_position);
    const capacity = seat_type === 'couple' ? 2 : 1;
    const seatsPerSide = halfWidth / capacity;
    return Array.from({ length: seatsPerSide * 2 }, (_, seatIndex) => {
      const seat_number = pad2(seatIndex + 1);
      const label = row_label + seat_number;
      return {
        id: uuid(`seat:${aud.id}:${label}`),
        auditorium_id: aud.id,
        row_label,
        seat_number,
        row_position,
        column_position: 1 + seatIndex * capacity + Number(seatIndex >= seatsPerSide),
        seat_type,
        capacity,
        is_active: true,
        label,
      };
    });
  });
  const seats = [...base.map(seat => ({ ...seat, column_position: seat.column_position + offset })), ...extra];
  if (!rearCouples) return seats;

  const finalRow = existingRows + extraRows.length;
  const couples = seats.filter(seat => seat.seat_type === 'couple');
  const left = couples.filter(seat => seat.column_position <= halfWidth);
  const right = couples.filter(seat => seat.column_position > halfWidth);
  const aisle = 2 * Math.max(left.length, right.length) + 1;
  const rearColumns = new Map([
    ...left.map((seat, index) => [seat.id, aisle - 2 * (left.length - index)]),
    ...right.map((seat, index) => [seat.id, aisle + 1 + 2 * index]),
  ]);

  return seats.map(seat => ({
    ...seat,
    row_position: seat.seat_type === 'couple' ? finalRow - 1
      : seat.row_position - Number(seat.row_position > existingRows),
    column_position: rearColumns.get(seat.id) ?? seat.column_position + aisle - halfWidth - 1,
  }));
}

function baseSeatsOfAuditorium(aud, originalPositions) {
  return buildLayout(aud.layout).map((s, i) => {
    const label = `${s.row_label}${s.seat_number}`;
    const middle = (LAYOUTS[aud.layout]?.cols ?? 0) / 2;
    const crossesAisle = s.column_position <= middle && s.column_position + s.capacity - 1 > middle;
    const column = s.column_position + (s.column_position > middle ? 1 : 0)
      + (aud.layout === 'medium' && s.capacity === 2 ? (crossesAisle ? 2 : Number(s.column_position > middle)) : 0);
    return {
      ...s,
      column_position: !originalPositions && !zonedLayouts[aud.layout] ? column : s.column_position,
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
