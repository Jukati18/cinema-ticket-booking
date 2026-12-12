import { describe, expect, it } from 'vitest';
import {
  assertShowtimeOnSale,
  effectiveSeatStatus,
  validateAndValidateSeatSelection,
} from '../../src/services/holds.service.js';

function makeSeatRow({
  seatId,
  rowLabel = 'A',
  seatNumber,
  rowPosition = 1,
  columnPosition,
  seatType = 'standard',
  capacity = 1,
  ssStatus = 'available',
  currentHoldId = null,
  holdStatus = null,
  holdExpiresAt = null,
}) {
  return {
    seat_id: seatId,
    row_label: rowLabel,
    seat_number: seatNumber ?? String(columnPosition).padStart(2, '0'),
    row_position: rowPosition,
    column_position: columnPosition,
    seat_type: seatType,
    capacity,
    ss_status: ssStatus,
    current_hold_id: currentHoldId,
    hold_status: holdStatus,
    hold_expires_at: holdExpiresAt,
  };
}

function buildStandardRow(count = 6, overrides = {}) {
  return Array.from({ length: count }, (_, idx) => {
    const col = idx + 1;
    const seatId = `seat-a${col}`;
    return makeSeatRow({
      seatId,
      columnPosition: col,
      ...(overrides[seatId] ?? {}),
    });
  });
}

function indexMap(seatIds) {
  const map = new Map();
  seatIds.forEach((id, idx) => {
    if (!map.has(id)) map.set(id, idx);
  });
  return map;
}

describe('HoldsService pure seat selection & orphan-seat rules', () => {
  const now = new Date('2026-12-12T10:00:00.000Z');

  it('accepts valid adjacent standard seats and couple seats within capacity limit', () => {
    const rows = [
      makeSeatRow({ seatId: 's1', rowLabel: 'E', rowPosition: 5, columnPosition: 1, seatType: 'couple', capacity: 2 }),
      makeSeatRow({ seatId: 's2', rowLabel: 'E', rowPosition: 5, columnPosition: 3, seatType: 'couple', capacity: 2 }),
      makeSeatRow({ seatId: 's3', rowLabel: 'E', rowPosition: 5, columnPosition: 5, seatType: 'standard', capacity: 1 }),
    ];
    const seatIds = ['s1', 's2', 's3'];

    const result = validateAndValidateSeatSelection({
      activeSeatRows: rows,
      seatIds,
      firstIndexBySeatId: indexMap(seatIds),
      auditoriumName: 'Room 1',
      exemptHoldId: null,
      now,
    });

    expect(result.totalCapacity).toBe(5);
    expect(result.targetRows).toHaveLength(3);
  });

  it('rejects leaving a single orphan seat between two newly selected seats', () => {
    const rows = buildStandardRow(6);
    const seatIds = ['seat-a2', 'seat-a4']; // leaves seat-a3 isolated

    expect(() =>
      validateAndValidateSeatSelection({
        activeSeatRows: rows,
        seatIds,
        firstIndexBySeatId: indexMap(seatIds),
        auditoriumName: 'Room 1',
        exemptHoldId: null,
        now,
      }),
    ).toThrowError(/single isolated available seat in row A/i);
  });

  it('rejects leaving a single orphan seat between an existing booked/held seat and a selected seat', () => {
    const rows = buildStandardRow(6, {
      'seat-a1': { ssStatus: 'booked' },
    });
    const seatIds = ['seat-a3']; // leaves seat-a2 isolated between booked A1 and selected A3

    expect(() =>
      validateAndValidateSeatSelection({
        activeSeatRows: rows,
        seatIds,
        firstIndexBySeatId: indexMap(seatIds),
        auditoriumName: 'Room 1',
        exemptHoldId: null,
        now,
      }),
    ).toThrowError(/Seat A02 would be left isolated|single isolated available seat/i);
  });

  it('allows leaving 1 empty seat at the edge of the row or 2 empty seats in the middle', () => {
    const rows = buildStandardRow(6);
    // A2 & A3 selected -> A1 at edge is NOT between two occupied seats
    const edgeSelection = validateAndValidateSeatSelection({
      activeSeatRows: rows,
      seatIds: ['seat-a2', 'seat-a3'],
      firstIndexBySeatId: indexMap(['seat-a2', 'seat-a3']),
      auditoriumName: 'Room 1',
      exemptHoldId: null,
      now,
    });
    expect(edgeSelection.totalCapacity).toBe(2);

    // A1 & A4 selected -> A2 and A3 are 2 contiguous empty seats (not orphan)
    const twoGapSelection = validateAndValidateSeatSelection({
      activeSeatRows: rows,
      seatIds: ['seat-a1', 'seat-a4'],
      firstIndexBySeatId: indexMap(['seat-a1', 'seat-a4']),
      auditoriumName: 'Room 1',
      exemptHoldId: null,
      now,
    });
    expect(twoGapSelection.totalCapacity).toBe(2);
  });

  it('allows selecting seats across an aisle gap without triggering orphan-seat error', () => {
    const rows = [
      makeSeatRow({ seatId: 'seat-a1', columnPosition: 1 }),
      makeSeatRow({ seatId: 'seat-a2', columnPosition: 2 }),
      // columnPosition 3 is an aisle (no physical seat), then seat-a3 at col 4
      makeSeatRow({ seatId: 'seat-a3', columnPosition: 4 }),
    ];
    const seatIds = ['seat-a1', 'seat-a3'];

    const result = validateAndValidateSeatSelection({
      activeSeatRows: rows,
      seatIds,
      firstIndexBySeatId: indexMap(seatIds),
      auditoriumName: 'Room 1',
      exemptHoldId: null,
      now,
    });

    expect(result.totalCapacity).toBe(2);
  });

  it('rejects selection when total seat capacity exceeds 8 (counting couple seats as 2)', () => {
    const rows = [
      makeSeatRow({ seatId: 'c1', rowLabel: 'F', rowPosition: 6, columnPosition: 1, seatType: 'couple', capacity: 2 }),
      makeSeatRow({ seatId: 'c2', rowLabel: 'F', rowPosition: 6, columnPosition: 3, seatType: 'couple', capacity: 2 }),
      makeSeatRow({ seatId: 'c3', rowLabel: 'F', rowPosition: 6, columnPosition: 5, seatType: 'couple', capacity: 2 }),
      makeSeatRow({ seatId: 'c4', rowLabel: 'F', rowPosition: 6, columnPosition: 7, seatType: 'couple', capacity: 2 }),
      makeSeatRow({ seatId: 's1', rowLabel: 'A', rowPosition: 1, columnPosition: 1, seatType: 'standard', capacity: 1 }),
    ];
    const seatIds = ['c1', 'c2', 'c3', 'c4', 's1']; // 2*4 + 1 = 9

    expect(() =>
      validateAndValidateSeatSelection({
        activeSeatRows: rows,
        seatIds,
        firstIndexBySeatId: indexMap(seatIds),
        auditoriumName: 'Room 1',
        exemptHoldId: null,
        now,
      }),
    ).toThrowError(/Total seat capacity cannot exceed 8 per hold/i);
  });

  it('rejects seats not belonging to the auditorium (422 SEAT_NOT_SELECTABLE)', () => {
    const rows = buildStandardRow(3);
    const seatIds = ['seat-a1', 'unknown-seat'];

    expect(() =>
      validateAndValidateSeatSelection({
        activeSeatRows: rows,
        seatIds,
        firstIndexBySeatId: indexMap(seatIds),
        auditoriumName: 'Room 1',
        exemptHoldId: null,
        now,
      }),
    ).toThrowError(/do not belong to the showtime auditorium/i);
  });

  it('rejects booked seats (409) and actively held seats from another session (409)', () => {
    const futureExpiry = new Date(now.getTime() + 5 * 60_000).toISOString();
    const rowsWithBooked = buildStandardRow(3, {
      'seat-a1': { ssStatus: 'booked' },
    });

    expect(() =>
      validateAndValidateSeatSelection({
        activeSeatRows: rowsWithBooked,
        seatIds: ['seat-a1'],
        firstIndexBySeatId: indexMap(['seat-a1']),
        auditoriumName: 'Room 1',
        exemptHoldId: null,
        now,
      }),
    ).toThrowError(/already booked/i);

    const rowsWithHeld = buildStandardRow(3, {
      'seat-a2': {
        ssStatus: 'held',
        currentHoldId: 'hold-other',
        holdStatus: 'active',
        holdExpiresAt: futureExpiry,
      },
    });

    expect(() =>
      validateAndValidateSeatSelection({
        activeSeatRows: rowsWithHeld,
        seatIds: ['seat-a2'],
        firstIndexBySeatId: indexMap(['seat-a2']),
        auditoriumName: 'Room 1',
        exemptHoldId: 'hold-mine',
        now,
      }),
    ).toThrowError(/already held by another session/i);
  });

  it('treats expired holds as available and allows updating own exemptHoldId', () => {
    const pastExpiry = new Date(now.getTime() - 1000).toISOString();
    const futureExpiry = new Date(now.getTime() + 60_000).toISOString();

    expect(
      effectiveSeatStatus(
        {
          ss_status: 'held',
          current_hold_id: 'h1',
          hold_status: 'active',
          hold_expires_at: pastExpiry,
        },
        now,
      ),
    ).toBe('available');

    const rows = buildStandardRow(3, {
      'seat-a1': {
        ssStatus: 'held',
        currentHoldId: 'hold-mine',
        holdStatus: 'active',
        holdExpiresAt: futureExpiry,
      },
      'seat-a2': {
        ssStatus: 'held',
        currentHoldId: 'hold-expired',
        holdStatus: 'active',
        holdExpiresAt: pastExpiry,
      },
    });

    const result = validateAndValidateSeatSelection({
      activeSeatRows: rows,
      seatIds: ['seat-a1', 'seat-a2'],
      firstIndexBySeatId: indexMap(['seat-a1', 'seat-a2']),
      auditoriumName: 'Room 1',
      exemptHoldId: 'hold-mine',
      now,
    });

    expect(result.totalCapacity).toBe(2);
  });

  it('assertShowtimeOnSale rejects closed or already-started showtimes', () => {
    const futureStart = new Date(now.getTime() + 30 * 60_000).toISOString();
    const pastStart = new Date(now.getTime() - 1000).toISOString();

    expect(() => assertShowtimeOnSale({ status: 'on_sale', starts_at: futureStart }, now)).not.toThrow();
    expect(() => assertShowtimeOnSale({ status: 'closed', starts_at: futureStart }, now)).toThrowError(
      /not open for ticket sales/i,
    );
    expect(() => assertShowtimeOnSale({ status: 'on_sale', starts_at: pastStart }, now)).toThrowError(
      /not open for ticket sales/i,
    );
  });
});
