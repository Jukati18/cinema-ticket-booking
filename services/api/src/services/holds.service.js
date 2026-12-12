import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { ApiError } from '../utils/api-error.js';

export function hashBookingToken(rawToken) {
  return createHash('sha256').update(String(rawToken)).digest('hex');
}

function generateBookingToken() {
  return `bk_${randomBytes(24).toString('base64url')}`;
}

function hashesMatch(hashA, hashB) {
  if (!hashA || !hashB || hashA.length !== 64 || hashB.length !== 64) return false;
  return timingSafeEqual(Buffer.from(hashA, 'utf8'), Buffer.from(hashB, 'utf8'));
}

function toIsoString(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function effectiveSeatStatus(row, now) {
  if (row.ss_status === 'booked') return 'booked';
  if (
    row.ss_status === 'held' &&
    row.current_hold_id &&
    row.hold_status === 'active' &&
    row.hold_expires_at &&
    new Date(row.hold_expires_at).getTime() > now.getTime()
  ) {
    return 'held';
  }
  return 'available';
}

export function assertShowtimeOnSale(showtime, now) {
  if (showtime.status !== 'on_sale' || now.getTime() >= new Date(showtime.starts_at).getTime()) {
    throw new ApiError(422, 'SHOWTIME_NOT_ON_SALE', 'Showtime is not open for ticket sales');
  }
}

export function validateAndValidateSeatSelection({
  activeSeatRows,
  seatIds,
  firstIndexBySeatId,
  auditoriumName,
  exemptHoldId,
  now,
}) {
  const bySeatId = new Map(activeSeatRows.map((r) => [r.seat_id, r]));

  // 1. All seats must belong to the showtime's auditorium and be active
  const invalidDetails = [];
  for (const seatId of seatIds) {
    if (!bySeatId.has(seatId)) {
      const idx = firstIndexBySeatId.get(seatId) ?? 0;
      invalidDetails.push({
        field: `seatIds[${idx}]`,
        code: 'invalid_auditorium_seat',
        message: `Seat does not belong to ${auditoriumName}`,
      });
    }
  }
  if (invalidDetails.length > 0) {
    throw new ApiError(
      422,
      'SEAT_NOT_SELECTABLE',
      'One or more seats do not belong to the showtime auditorium or are unavailable',
      invalidDetails,
    );
  }

  const targetRows = seatIds.map((id) => bySeatId.get(id));

  // 2. Total capacity <= 8
  const totalCapacity = targetRows.reduce((sum, r) => sum + Number(r.capacity), 0);
  if (totalCapacity > 8) {
    throw new ApiError(422, 'SEAT_LIMIT_EXCEEDED', 'Total seat capacity cannot exceed 8 per hold');
  }

  // 3. Availability check (all-or-nothing)
  const bookedDetails = [];
  const heldDetails = [];

  for (const row of targetRows) {
    const status = effectiveSeatStatus(row, now);
    const idx = firstIndexBySeatId.get(row.seat_id) ?? 0;
    const label = `${row.row_label}${row.seat_number}`;

    if (status === 'booked') {
      bookedDetails.push({
        field: `seatIds[${idx}]`,
        code: 'seat_booked',
        message: `Seat ${label} is booked`,
      });
    } else if (status === 'held' && row.current_hold_id !== exemptHoldId) {
      heldDetails.push({
        field: `seatIds[${idx}]`,
        code: 'seat_held',
        message: `Seat ${label} is held`,
      });
    }
  }

  if (bookedDetails.length > 0) {
    throw new ApiError(409, 'SEAT_ALREADY_BOOKED', 'One or more seats are already booked', bookedDetails);
  }
  if (heldDetails.length > 0) {
    throw new ApiError(
      409,
      'SEAT_ALREADY_HELD',
      'One or more seats are already held by another session',
      heldDetails,
    );
  }

  // 4. Orphan-seat rule: disallow leaving a single isolated available seat between occupied/selected seats
  const selectedSet = new Set(seatIds);
  const occupiedAfter = new Set(seatIds);

  for (const row of activeSeatRows) {
    const status = effectiveSeatStatus(row, now);
    if (status === 'booked' || (status === 'held' && row.current_hold_id !== exemptHoldId)) {
      occupiedAfter.add(row.seat_id);
    }
  }

  const touchedRowPositions = new Set(targetRows.map((r) => r.row_position));
  const seatsByRow = new Map();
  for (const row of activeSeatRows) {
    if (!touchedRowPositions.has(row.row_position)) continue;
    if (!seatsByRow.has(row.row_position)) seatsByRow.set(row.row_position, []);
    seatsByRow.get(row.row_position).push(row);
  }

  for (const rowList of seatsByRow.values()) {
    rowList.sort((a, b) => a.column_position - b.column_position);
    for (let i = 1; i < rowList.length - 1; i++) {
      const left = rowList[i - 1];
      const mid = rowList[i];
      const right = rowList[i + 1];

      if (Number(mid.capacity) !== 1) continue;
      const noLeftAisle = left.column_position + Number(left.capacity) === mid.column_position;
      const noRightAisle = mid.column_position + Number(mid.capacity) === right.column_position;
      if (!noLeftAisle || !noRightAisle) continue;

      if (
        !occupiedAfter.has(mid.seat_id) &&
        occupiedAfter.has(left.seat_id) &&
        occupiedAfter.has(right.seat_id) &&
        (selectedSet.has(left.seat_id) || selectedSet.has(right.seat_id))
      ) {
        const midLabel = `${mid.row_label}${mid.seat_number}`;
        throw new ApiError(
          422,
          'ORPHAN_SEAT_NOT_ALLOWED',
          `Selection leaves a single isolated available seat in row ${mid.row_label}`,
          [
            {
              field: 'seatIds',
              code: 'orphan_seat',
              message: `Seat ${midLabel} would be left isolated`,
            },
          ],
        );
      }
    }
  }

  return { targetRows, totalCapacity };
}

export class HoldsService {
  constructor(holdsRepository, options = {}) {
    this.holdsRepository = holdsRepository;
    this.holdTtlSeconds = options.holdTtlSeconds ?? env.HOLD_TTL_SECONDS;
    this.maxActiveHoldsPerIp = options.maxActiveHoldsPerIp ?? 3;
  }

  async getShowtimeSeats(showtimeId, caller = {}) {
    const now = new Date();
    const showtime = await this.holdsRepository.findPublicShowtimeForSeats(showtimeId);
    if (!showtime) {
      throw new ApiError(404, 'NOT_FOUND', 'Showtime not found');
    }

    assertShowtimeOnSale(showtime, now);

    const [seatRows, priceMap] = await Promise.all([
      this.holdsRepository.listShowtimeSeatRows(showtimeId),
      this.holdsRepository.getPriceMapForFormat(showtime.format),
    ]);

    const activeSeats = seatRows.filter((r) => r.is_active);
    const rows = activeSeats.reduce((max, r) => Math.max(max, Number(r.row_position)), 1);
    const columns = activeSeats.reduce(
      (max, r) => Math.max(max, Number(r.column_position) + Number(r.capacity) - 1),
      1,
    );

    const seats = activeSeats.map((r) => {
      const status = effectiveSeatStatus(r, now);
      let heldByMe = false;
      if (status === 'held') {
        if (caller.userId && r.hold_user_id === caller.userId) {
          heldByMe = true;
        } else if (caller.tokenHash && hashesMatch(r.hold_token_hash, caller.tokenHash)) {
          heldByMe = true;
        }
      }

      return {
        id: r.seat_id,
        rowLabel: r.row_label,
        seatNumber: r.seat_number,
        label: `${r.row_label}${r.seat_number}`,
        rowPosition: Number(r.row_position),
        columnPosition: Number(r.column_position),
        type: r.seat_type,
        capacity: Number(r.capacity),
        priceAmount: priceMap.get(r.seat_type) ?? 0,
        status,
        heldByMe,
      };
    });

    return {
      data: {
        showtimeId: showtime.id,
        showtimeStatus: showtime.status,
        auditorium: {
          id: showtime.auditorium_id,
          name: showtime.auditorium_name,
        },
        rows,
        columns,
        seats,
      },
    };
  }

  async createSeatHold(showtimeId, { seatIds, firstIndexBySeatId }, caller = {}) {
    return this.holdsRepository.transaction(async (trx) => {
      const now = new Date();
      const showtime = await this.holdsRepository.findPublicShowtimeForSeats(showtimeId, trx, { lock: true });
      if (!showtime) {
        throw new ApiError(404, 'NOT_FOUND', 'Showtime not found');
      }

      assertShowtimeOnSale(showtime, now);

      // Clean up any expired holds on this showtime before locking/validating
      await this.holdsRepository.releaseExpiredHoldsOnShowtime(showtimeId, now, trx);

      const previousHold = await this.holdsRepository.findOwnerActiveHold(caller, now, trx);
      const releasablePreviousHold = previousHold && !previousHold.booking_id ? previousHold : null;

      // Lock all showtime_seats rows of this showtime in deterministic order
      const allSeatRows = await this.holdsRepository.listShowtimeSeatRows(showtimeId, trx, { lock: true });
      const activeSeatRows = allSeatRows.filter((r) => r.is_active);
      const priceMap = await this.holdsRepository.getPriceMapForFormat(showtime.format, trx);

      const { targetRows, totalCapacity } = validateAndValidateSeatSelection({
        activeSeatRows,
        seatIds,
        firstIndexBySeatId,
        auditoriumName: showtime.auditorium_name,
        exemptHoldId: releasablePreviousHold?.id ?? null,
        now,
      });

      if (!caller.userId && caller.clientIp && this.maxActiveHoldsPerIp > 0) {
        const activeIpCount = await this.holdsRepository.countActiveHoldsForIp(
          caller.clientIp,
          now,
          { excludeHoldId: releasablePreviousHold?.id ?? null },
          trx,
        );
        if (activeIpCount >= this.maxActiveHoldsPerIp) {
          throw new ApiError(429, 'RATE_LIMITED', 'Too many active seat holds from this IP address');
        }
      }

      const showtimeStartMs = new Date(showtime.starts_at).getTime();
      const expiresAt = new Date(Math.min(now.getTime() + this.holdTtlSeconds * 1000, showtimeStartMs));
      if (expiresAt.getTime() <= now.getTime()) {
        throw new ApiError(422, 'SHOWTIME_NOT_ON_SALE', 'Showtime is no longer open for ticket sales');
      }

      if (releasablePreviousHold) {
        await this.holdsRepository.releaseHold(releasablePreviousHold.id, now, trx);
      }

      const rawBookingToken = caller.userId ? null : generateBookingToken();
      const tokenHash = hashBookingToken(rawBookingToken ?? `usr_${randomBytes(24).toString('hex')}`);

      const holdRow = await this.holdsRepository.insertHold(
        {
          showtimeId,
          userId: caller.userId ?? null,
          tokenHash,
          clientIp: caller.clientIp ?? null,
          createdAt: now,
          expiresAt,
        },
        trx,
      );

      await this.holdsRepository.assignSeatsToHold(showtimeId, seatIds, holdRow.id, now, trx);

      const heldSeats = [...targetRows]
        .sort((a, b) => a.row_position - b.row_position || a.column_position - b.column_position)
        .map((r) => ({
          id: r.seat_id,
          label: `${r.row_label}${r.seat_number}`,
          type: r.seat_type,
          capacity: Number(r.capacity),
          priceAmount: priceMap.get(r.seat_type) ?? 0,
        }));

      const seatsAmount = heldSeats.reduce((sum, s) => sum + s.priceAmount, 0);

      return {
        data: {
          id: holdRow.id,
          showtimeId: holdRow.showtime_id,
          status: holdRow.status,
          bookingToken: rawBookingToken,
          seats: heldSeats,
          totalCapacity,
          seatsAmount,
          createdAt: toIsoString(holdRow.created_at),
          expiresAt: toIsoString(holdRow.expires_at),
        },
      };
    });
  }

  async getSeatHold(holdId, caller = {}) {
    const now = new Date();
    const hold = await this.holdsRepository.findHoldWithShowtime(holdId);
    if (!hold || !this.#isOwner(hold, caller)) {
      throw new ApiError(404, 'NOT_FOUND', 'Seat hold not found');
    }

    if (hold.status !== 'active' || new Date(hold.expires_at).getTime() <= now.getTime()) {
      throw new ApiError(409, 'HOLD_EXPIRED', 'The seat hold has expired or been released');
    }

    const seats = await this.holdsRepository.listHeldSeats(hold.id, hold.format);
    const totalCapacity = seats.reduce((sum, s) => sum + s.capacity, 0);
    const seatsAmount = seats.reduce((sum, s) => sum + s.priceAmount, 0);

    return {
      data: {
        id: hold.id,
        status: 'active',
        showtime: {
          id: hold.showtime_id,
          movieTitle: hold.movie_title,
          cinemaName: hold.cinema_name,
          auditoriumName: hold.auditorium_name,
          format: hold.format,
          startTime: toIsoString(hold.starts_at),
        },
        seats,
        totalCapacity,
        seatsAmount,
        createdAt: toIsoString(hold.created_at),
        expiresAt: toIsoString(hold.expires_at),
      },
    };
  }

  async updateSeatHold(holdId, { seatIds, firstIndexBySeatId }, caller = {}) {
    return this.holdsRepository.transaction(async (trx) => {
      const now = new Date();
      const hold = await this.holdsRepository.findHoldWithShowtime(holdId, trx, { lock: true });
      if (!hold || !this.#isOwner(hold, caller)) {
        throw new ApiError(404, 'NOT_FOUND', 'Seat hold not found');
      }
      await this.holdsRepository.findPublicShowtimeForSeats(hold.showtime_id, trx, { lock: true });

      if (hold.booking_id || hold.status === 'consumed') {
        throw new ApiError(
          409,
          'HOLD_ALREADY_USED',
          'Cannot modify hold because a booking has already been created from it',
        );
      }

      if (hold.status !== 'active' || new Date(hold.expires_at).getTime() <= now.getTime()) {
        throw new ApiError(409, 'HOLD_EXPIRED', 'The seat hold has expired or been released');
      }

      if (hold.showtime_status !== 'on_sale' || now.getTime() >= new Date(hold.starts_at).getTime()) {
        throw new ApiError(422, 'SHOWTIME_NOT_ON_SALE', 'Showtime is not open for ticket sales');
      }

      await this.holdsRepository.releaseExpiredHoldsOnShowtime(hold.showtime_id, now, trx);
      const allSeatRows = await this.holdsRepository.listShowtimeSeatRows(hold.showtime_id, trx, { lock: true });
      const activeSeatRows = allSeatRows.filter((r) => r.is_active);
      const priceMap = await this.holdsRepository.getPriceMapForFormat(hold.format, trx);

      const { targetRows, totalCapacity } = validateAndValidateSeatSelection({
        activeSeatRows,
        seatIds,
        firstIndexBySeatId,
        auditoriumName: hold.auditorium_name,
        exemptHoldId: hold.id,
        now,
      });

      // Release previous seats of this hold and assign new seat set while keeping original expires_at
      await trx('showtime_seats')
        .where({ showtime_id: hold.showtime_id, current_hold_id: hold.id })
        .update({ status: 'available', current_hold_id: null, updated_at: now });

      await this.holdsRepository.assignSeatsToHold(hold.showtime_id, seatIds, hold.id, now, trx);
      await trx('seat_holds').where({ id: hold.id }).update({ updated_at: now });

      const seats = [...targetRows]
        .sort((a, b) => a.row_position - b.row_position || a.column_position - b.column_position)
        .map((r) => ({
          id: r.seat_id,
          label: `${r.row_label}${r.seat_number}`,
          type: r.seat_type,
          capacity: Number(r.capacity),
          priceAmount: priceMap.get(r.seat_type) ?? 0,
        }));

      const seatsAmount = seats.reduce((sum, s) => sum + s.priceAmount, 0);

      return {
        data: {
          id: hold.id,
          status: 'active',
          showtime: {
            id: hold.showtime_id,
            movieTitle: hold.movie_title,
            cinemaName: hold.cinema_name,
            auditoriumName: hold.auditorium_name,
            format: hold.format,
            startTime: toIsoString(hold.starts_at),
          },
          seats,
          totalCapacity,
          seatsAmount,
          createdAt: toIsoString(hold.created_at),
          expiresAt: toIsoString(hold.expires_at),
        },
      };
    });
  }

  async releaseSeatHold(holdId, caller = {}) {
    await this.holdsRepository.transaction(async (trx) => {
      const now = new Date();
      const hold = await this.holdsRepository.findHoldWithShowtime(holdId, trx, { lock: true });
      if (!hold || !this.#isOwner(hold, caller)) {
        throw new ApiError(404, 'NOT_FOUND', 'Seat hold not found');
      }

      if (hold.booking_id || hold.status === 'consumed') {
        throw new ApiError(
          409,
          'HOLD_ALREADY_USED',
          'Cannot release hold because a booking has already been created from it',
        );
      }

      if (hold.status === 'active') {
        await this.holdsRepository.releaseHold(hold.id, now, trx);
      }
    });
  }

  #isOwner(hold, caller) {
    if (caller.userId && hold.user_id === caller.userId) return true;
    if (caller.tokenHash && hashesMatch(hold.hold_token_hash, caller.tokenHash)) return true;
    return false;
  }
}
