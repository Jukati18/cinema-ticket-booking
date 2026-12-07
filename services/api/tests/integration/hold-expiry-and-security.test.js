import { randomUUID } from 'node:crypto';
import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { createApp } from '../../src/app.js';
import { expireStaleHoldsAndBookings, startHoldExpiryJob } from '../../src/jobs/hold-expiry.job.js';
import { hashBookingToken } from '../../src/services/holds.service.js';

describe('UC22 hold expiry cleanup job & DB error sanitization', () => {
  let testDb;
  let testAuditoriumId;
  let testShowtimeId;
  let seatIds;

  beforeAll(async () => {
    testDb = knex(knexfile.test);
    await testDb.raw('SELECT 1');

    const [aud] = await testDb('auditoriums')
      .insert({
        cinema_id: ID.cinema(1),
        name: `Phòng Expiry ${Date.now()}`,
        is_active: true,
      })
      .returning(['id']);
    testAuditoriumId = aud.id;

    const insertedSeats = await testDb('seats')
      .insert([
        { auditorium_id: testAuditoriumId, row_label: 'A', seat_number: '01', row_position: 1, column_position: 1, seat_type: 'standard', capacity: 1, is_active: true },
        { auditorium_id: testAuditoriumId, row_label: 'A', seat_number: '02', row_position: 1, column_position: 2, seat_type: 'standard', capacity: 1, is_active: true },
      ])
      .returning(['id']);
    seatIds = insertedSeats.map((s) => s.id);

    const startsAt = new Date(Date.now() + 90 * 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 120 * 60_000);
    const [st] = await testDb('showtimes')
      .insert({
        movie_id: ID.movie(1),
        auditorium_id: testAuditoriumId,
        format: '2D',
        starts_at: startsAt,
        ends_at: endsAt,
        status: 'on_sale',
      })
      .returning(['id']);
    testShowtimeId = st.id;

    await testDb('showtime_seats').insert(
      seatIds.map((seatId) => ({
        showtime_id: testShowtimeId,
        seat_id: seatId,
        status: 'available',
        current_hold_id: null,
        current_booking_id: null,
      })),
    );
  });

  afterAll(async () => {
    if (testDb) {
      if (testShowtimeId) {
        await testDb('showtime_seats')
          .where({ showtime_id: testShowtimeId })
          .update({ status: 'available', current_hold_id: null, current_booking_id: null });
        await testDb('bookings').where({ showtime_id: testShowtimeId }).del();
        await testDb('seat_holds').where({ showtime_id: testShowtimeId }).del();
        await testDb('showtimes').where({ id: testShowtimeId }).del();
      }
      if (testAuditoriumId) {
        await testDb('auditoriums').where({ id: testAuditoriumId }).del();
      }
      await testDb.destroy();
    }
  });

  it('expires stale holds and pending_payment bookings while leaving active holds untouched', async () => {
    const now = new Date();
    const pastCreated = new Date(now.getTime() - 10 * 60_000);
    const pastExpired = new Date(now.getTime() - 2 * 60_000);
    const futureExpired = new Date(now.getTime() + 5 * 60_000);

    // 1. Stale hold + pending_payment booking on seat[0]
    const [staleHold] = await testDb('seat_holds')
      .insert({
        showtime_id: testShowtimeId,
        user_id: null,
        hold_token_hash: hashBookingToken(`bk_stale_${randomUUID()}`),
        status: 'active',
        created_at: pastCreated,
        expires_at: pastExpired,
      })
      .returning(['id']);

    await testDb('showtime_seats')
      .where({ showtime_id: testShowtimeId, seat_id: seatIds[0] })
      .update({ status: 'held', current_hold_id: staleHold.id });

    const [staleBooking] = await testDb('bookings')
      .insert({
        seat_hold_id: staleHold.id,
        booking_code: 'EXPTST23',
        user_id: null,
        showtime_id: testShowtimeId,
        contact_name: 'Expired Guest',
        contact_email: 'expired.job@example.test',
        contact_phone: '0901111222',
        status: 'pending_payment',
        created_at: pastCreated,
        payment_due_at: pastExpired,
        seats_amount: 75000,
        combos_amount: 0,
        total_amount: 75000,
        refund_status: 'none',
        refunded_amount: 0,
      })
      .returning(['id']);

    // 2. Active (non-expired) hold on seat[1]
    const [activeHold] = await testDb('seat_holds')
      .insert({
        showtime_id: testShowtimeId,
        user_id: null,
        hold_token_hash: hashBookingToken(`bk_active_${randomUUID()}`),
        status: 'active',
        created_at: now,
        expires_at: futureExpired,
      })
      .returning(['id']);

    await testDb('showtime_seats')
      .where({ showtime_id: testShowtimeId, seat_id: seatIds[1] })
      .update({ status: 'held', current_hold_id: activeHold.id });

    const summary = await expireStaleHoldsAndBookings(testDb, { now });
    expect(summary.expiredHolds).toBeGreaterThanOrEqual(1);
    expect(summary.expiredBookings).toBeGreaterThanOrEqual(1);
    expect(summary.releasedSeats).toBeGreaterThanOrEqual(1);

    const staleHoldRow = await testDb('seat_holds').where({ id: staleHold.id }).first();
    const staleBookingRow = await testDb('bookings').where({ id: staleBooking.id }).first();
    const releasedSeatRow = await testDb('showtime_seats')
      .where({ showtime_id: testShowtimeId, seat_id: seatIds[0] })
      .first();

    expect(staleHoldRow.status).toBe('expired');
    expect(staleBookingRow.status).toBe('expired');
    expect(releasedSeatRow.status).toBe('available');
    expect(releasedSeatRow.current_hold_id).toBeNull();

    // Active hold on seat[1] remains untouched
    const activeHoldRow = await testDb('seat_holds').where({ id: activeHold.id }).first();
    const activeSeatRow = await testDb('showtime_seats')
      .where({ showtime_id: testShowtimeId, seat_id: seatIds[1] })
      .first();
    expect(activeHoldRow.status).toBe('active');
    expect(activeSeatRow.status).toBe('held');
    expect(activeSeatRow.current_hold_id).toBe(activeHold.id);

    // startHoldExpiryJob starts and stops cleanly
    const job = startHoldExpiryJob(testDb, { intervalMs: 60_000, logger: pino({ enabled: false }) });
    await job.tick();
    job.stop();
  });

  it('never leaks database errors, SQL queries, or stack traces on unexpected internal errors', async () => {
    const faultyCatalogService = {
      listCinemas: async () => {
        const pgErr = new Error('SELECT * FROM cinemas WHERE secret_col = 1 -- relation "cinemas" does not exist');
        pgErr.code = '42P01';
        pgErr.detail = 'PostgreSQL internal detail';
        pgErr.table = 'cinemas';
        throw pgErr;
      },
    };

    const app = createApp({
      db: testDb,
      logger: pino({ enabled: false }),
      globalLimiter: (_req, _res, next) => next(),
      catalogService: faultyCatalogService,
    });

    const res = await request(app).get('/api/v1/cinemas');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
        requestId: res.headers['x-request-id'],
      },
    });
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('SELECT');
    expect(serialized).not.toContain('42P01');
    expect(serialized).not.toContain('PostgreSQL');
    expect(serialized).not.toContain('stack');
  });
});
