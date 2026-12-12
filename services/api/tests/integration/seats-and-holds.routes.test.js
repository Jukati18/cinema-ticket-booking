import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { createApp } from '../../src/app.js';
import { hashBookingToken } from '../../src/services/holds.service.js';

describe('Seat map and atomic seat holds (/api/v1/showtimes/:id/seats, /holds)', () => {
  let testDb;
  let app;
  let showtimeSmallId;
  let showtimeLargeId;
  let seatByLabelSmall;
  let seatByLabelLarge;

  async function createIsolatedOnSaleShowtime(auditoriumId, daysAheadOffset) {
    const start = new Date(Date.now() + daysAheadOffset * 86_400_000);
    start.setUTCHours(6, 0, 0, 0);
    const end = new Date(start.getTime() + 125 * 60_000);

    const [st] = await testDb('showtimes')
      .insert({
        movie_id: ID.movie(1),
        auditorium_id: auditoriumId,
        format: '2D',
        starts_at: start,
        ends_at: end,
        status: 'on_sale',
      })
      .returning(['id']);

    const physicalSeats = await testDb('seats')
      .where({ auditorium_id: auditoriumId })
      .select('id', 'row_label', 'seat_number', 'is_active');

    await testDb('showtime_seats').insert(
      physicalSeats.map((s) => ({
        showtime_id: st.id,
        seat_id: s.id,
        status: 'available',
        current_hold_id: null,
        current_booking_id: null,
      })),
    );

    const byLabel = new Map(physicalSeats.map((s) => [`${s.row_label}${s.seat_number}`, s]));
    return { showtimeId: st.id, byLabel };
  }

  beforeAll(async () => {
    testDb = knex(knexfile.test);
    await testDb.raw('SELECT 1');
    app = createApp({
      db: testDb,
      logger: pino({ enabled: false }),
      globalLimiter: (_req, _res, next) => next(),
      authLimiter: (_req, _res, next) => next(),
    });

    const small = await createIsolatedOnSaleShowtime(ID.auditorium(1), 60); // 10 active seats (A01..A04, B01..B04, C01..C02)
    showtimeSmallId = small.showtimeId;
    seatByLabelSmall = small.byLabel;

    const large = await createIsolatedOnSaleShowtime(ID.auditorium(2), 61); // 36 seats (A08 is inactive)
    showtimeLargeId = large.showtimeId;
    seatByLabelLarge = large.byLabel;
  });

  afterAll(async () => {
    if (testDb) {
      for (const stId of [showtimeSmallId, showtimeLargeId].filter(Boolean)) {
        await testDb('showtime_seats')
          .where({ showtime_id: stId })
          .update({ status: 'available', current_hold_id: null, current_booking_id: null });
        await testDb('bookings').where({ showtime_id: stId }).del();
        await testDb('seat_holds').where({ showtime_id: stId }).del();
        await testDb('showtimes').where({ id: stId }).del();
      }
      await testDb.destroy();
    }
  });

  describe('GET /api/v1/showtimes/:showtimeId/seats', () => {
    it('returns 200 with full grid coordinates, prices, active seats only, and heldByMe flags', async () => {
      const res = await request(app).get(`/api/v1/showtimes/${showtimeSmallId}/seats`);

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        showtimeId: showtimeSmallId,
        showtimeStatus: 'on_sale',
        auditorium: {
          id: ID.auditorium(1),
          name: 'Phòng 01',
        },
        rows: 7,
        columns: 17,
      });
      expect(res.body.data.seats).toHaveLength(64);
      expect(res.body.data.seats.filter(seat => seat.rowLabel === 'A').map(seat => seat.columnPosition))
        .toEqual([7, 8, 10, 11]);
      expect(res.body.data.seats.every(seat =>
        seat.columnPosition > 9 || seat.columnPosition + seat.capacity <= 9)).toBe(true);
      expect(res.body.data.seats.every(seat =>
        (seat.type === 'couple') === (seat.rowPosition === res.body.data.rows))).toBe(true);

      const a01 = res.body.data.seats.find((s) => s.label === 'A01');
      const c01 = res.body.data.seats.find((s) => s.label === 'C01');
      expect(a01).toMatchObject({
        id: seatByLabelSmall.get('A01').id,
        type: 'standard',
        capacity: 1,
        priceAmount: 75000,
        status: 'available',
        heldByMe: false,
      });
      expect(c01).toMatchObject({
        id: seatByLabelSmall.get('C01').id,
        type: 'couple',
        capacity: 2,
        priceAmount: 160000,
        status: 'available',
        heldByMe: false,
      });

      // Auditorium #2 has inactive seat A08 excluded from public selectable seat map
      const largeMap = await request(app).get(`/api/v1/showtimes/${showtimeLargeId}/seats`);
      expect(largeMap.status).toBe(200);
      expect(largeMap.body.data.seats.some((s) => s.label === 'A08')).toBe(false);
    });

    it('returns 400 on invalid UUID/query, 404 on missing showtime, and 422 when showtime is not on_sale', async () => {
      const badUuid = await request(app).get('/api/v1/showtimes/not-a-uuid/seats');
      expect(badUuid.status).toBe(400);
      expect(badUuid.body.error.code).toBe('VALIDATION_ERROR');

      const badQuery = await request(app).get(`/api/v1/showtimes/${showtimeSmallId}/seats?foo=bar`);
      expect(badQuery.status).toBe(400);
      expect(badQuery.body.error.code).toBe('INVALID_QUERY');

      const missing = await request(app).get('/api/v1/showtimes/00000000-0000-4000-8000-000000000999/seats');
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe('NOT_FOUND');

      const completed = await testDb('showtimes').where({ status: 'completed' }).first();
      const notOnSale = await request(app).get(`/api/v1/showtimes/${completed.id}/seats`);
      expect(notOnSale.status).toBe(422);
      expect(notOnSale.body.error.code).toBe('SHOWTIME_NOT_ON_SALE');
    });
  });

  describe('POST /api/v1/showtimes/:showtimeId/holds & /api/v1/holds/:holdId', () => {
    it('creates a 7-minute hold (201), deduplicates seatIds, and stores ONLY the SHA-256 hash of bookingToken', async () => {
      const a01Id = seatByLabelSmall.get('A01').id;
      const a02Id = seatByLabelSmall.get('A02').id;

      const res = await request(app)
        .post(`/api/v1/showtimes/${showtimeSmallId}/holds`)
        .send({ seatIds: [a01Id, a02Id, a01Id] });

      expect(res.status).toBe(201);
      expect(res.headers.location).toBe(`/api/v1/holds/${res.body.data.id}`);

      const { id: holdId, bookingToken, createdAt, expiresAt, seats, totalCapacity, seatsAmount } = res.body.data;
      expect(bookingToken).toMatch(/^bk_[A-Za-z0-9_-]+$/);
      expect(seats).toHaveLength(2);
      expect(totalCapacity).toBe(2);
      expect(seatsAmount).toBe(150000);
      expect(Date.parse(expiresAt) - Date.parse(createdAt)).toBe(420_000); // 7 minutes = 420s

      // Verify DB stores ONLY SHA-256 hash, never raw bookingToken
      const dbHold = await testDb('seat_holds').where({ id: holdId }).first();
      expect(dbHold.hold_token_hash).not.toBe(bookingToken);
      expect(dbHold.hold_token_hash).toBe(hashBookingToken(bookingToken));
      expect(dbHold.hold_token_hash).toMatch(/^[a-f0-9]{64}$/);

      // Seat map marks heldByMe=true ONLY for owner's X-Booking-Token
      const ownerMap = await request(app)
        .get(`/api/v1/showtimes/${showtimeSmallId}/seats`)
        .set('X-Booking-Token', bookingToken);
      expect(ownerMap.body.data.seats.find((s) => s.label === 'A01')).toMatchObject({
        status: 'held',
        heldByMe: true,
      });

      const strangerMap = await request(app).get(`/api/v1/showtimes/${showtimeSmallId}/seats`);
      expect(strangerMap.body.data.seats.find((s) => s.label === 'A01')).toMatchObject({
        status: 'held',
        heldByMe: false,
      });

      // All-or-nothing conflict: another session requesting [A02 (held), A03 (available)] gets 409 and A03 stays available
      const a03Id = seatByLabelSmall.get('A03').id;
      const conflictRes = await request(app)
        .post(`/api/v1/showtimes/${showtimeSmallId}/holds`)
        .send({ seatIds: [a02Id, a03Id] });

      expect(conflictRes.status).toBe(409);
      expect(conflictRes.body.error.code).toBe('SEAT_ALREADY_HELD');

      const mapAfterConflict = await request(app).get(`/api/v1/showtimes/${showtimeSmallId}/seats`);
      expect(mapAfterConflict.body.data.seats.find((s) => s.label === 'A03').status).toBe('available');

      // GET / PUT / DELETE /api/v1/holds/:holdId lifecycle + IDOR protection
      const unauthGet = await request(app).get(`/api/v1/holds/${holdId}`);
      expect(unauthGet.status).toBe(401);

      const wrongTokenGet = await request(app)
        .get(`/api/v1/holds/${holdId}`)
        .set('X-Booking-Token', 'bk_wrong_token');
      expect(wrongTokenGet.status).toBe(404);

      const okGet = await request(app)
        .get(`/api/v1/holds/${holdId}`)
        .set('X-Booking-Token', bookingToken);
      expect(okGet.status).toBe(200);
      expect(okGet.body.data.id).toBe(holdId);

      // PUT /holds/:holdId replaces seats atomically while keeping original expiresAt
      const putRes = await request(app)
        .put(`/api/v1/holds/${holdId}`)
        .set('X-Booking-Token', bookingToken)
        .send({ seatIds: [a02Id, a03Id] });
      expect(putRes.status).toBe(200);
      expect(putRes.body.data.expiresAt).toBe(expiresAt);
      expect(putRes.body.data.seats.map((s) => s.label)).toEqual(['A02', 'A03']);

      // DELETE /holds/:holdId voluntarily releases hold
      const delRes = await request(app)
        .delete(`/api/v1/holds/${holdId}`)
        .set('X-Booking-Token', bookingToken);
      expect(delRes.status).toBe(204);

      const mapAfterRelease = await request(app).get(`/api/v1/showtimes/${showtimeSmallId}/seats`);
      expect(mapAfterRelease.body.data.seats.find((s) => s.label === 'A02').status).toBe('available');
      expect(mapAfterRelease.body.data.seats.find((s) => s.label === 'A03').status).toBe('available');
    });

    it('handles concurrent race condition atomically so only one caller wins the contested seat', async () => {
      const b01Id = seatByLabelSmall.get('B01').id;
      const b02Id = seatByLabelSmall.get('B02').id;

      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/v1/showtimes/${showtimeSmallId}/holds`)
          .send({ seatIds: [b01Id] }),
        request(app)
          .post(`/api/v1/showtimes/${showtimeSmallId}/holds`)
          .send({ seatIds: [b01Id, b02Id] }),
      ]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([201, 409]);

      const winner = res1.status === 201 ? res1 : res2;
      const loser = res1.status === 409 ? res1 : res2;
      expect(loser.body.error.code).toBe('SEAT_ALREADY_HELD');

      // Clean up winner hold
      await request(app)
        .delete(`/api/v1/holds/${winner.body.data.id}`)
        .set('X-Booking-Token', winner.body.data.bookingToken);
    });

    it('treats expired holds as available immediately (lazy expiry) on both GET /seats and POST /holds', async () => {
      const c01Id = seatByLabelSmall.get('C01').id;

      // Insert an already-expired hold directly in DB
      const pastCreated = new Date(Date.now() - 10 * 60_000);
      const pastExpired = new Date(Date.now() - 3 * 60_000);
      const [expiredHold] = await testDb('seat_holds')
        .insert({
          showtime_id: showtimeSmallId,
          user_id: null,
          hold_token_hash: hashBookingToken('bk_expired_demo_token'),
          status: 'active',
          created_at: pastCreated,
          expires_at: pastExpired,
        })
        .returning(['id']);

      await testDb('showtime_seats')
        .where({ showtime_id: showtimeSmallId, seat_id: c01Id })
        .update({ status: 'held', current_hold_id: expiredHold.id });

      // GET /seats immediately reports C01 as available
      const seatMap = await request(app).get(`/api/v1/showtimes/${showtimeSmallId}/seats`);
      expect(seatMap.body.data.seats.find((s) => s.label === 'C01').status).toBe('available');

      // POST /holds succeeds and transitions expired hold to 'expired'
      const newHold = await request(app)
        .post(`/api/v1/showtimes/${showtimeSmallId}/holds`)
        .send({ seatIds: [c01Id] });
      expect(newHold.status).toBe(201);

      const oldHoldRow = await testDb('seat_holds').where({ id: expiredHold.id }).first();
      expect(oldHoldRow.status).toBe('expired');

      // Clean up
      await request(app)
        .delete(`/api/v1/holds/${newHold.body.data.id}`)
        .set('X-Booking-Token', newHold.body.data.bookingToken);
    });

    it('validates 400/404/409 (booked)/422 (orphan seat, capacity > 8, invalid auditorium/inactive seat)', async () => {
      // 400 empty seatIds & invalid UUID
      const emptyRes = await request(app)
        .post(`/api/v1/showtimes/${showtimeSmallId}/holds`)
        .send({ seatIds: [] });
      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.error.code).toBe('VALIDATION_ERROR');

      const badShowtime = await request(app)
        .post('/api/v1/showtimes/not-a-uuid/holds')
        .send({ seatIds: [seatByLabelSmall.get('A01').id] });
      expect(badShowtime.status).toBe(400);

      // 404 missing showtime
      const missingShowtime = await request(app)
        .post('/api/v1/showtimes/00000000-0000-4000-8000-000000000999/holds')
        .send({ seatIds: [seatByLabelSmall.get('A01').id] });
      expect(missingShowtime.status).toBe(404);

      // Holding B01 and B03 leaves B02 isolated in the large auditorium's left block.
      const orphanRes = await request(app)
        .post(`/api/v1/showtimes/${showtimeLargeId}/holds`)
        .send({
          seatIds: [seatByLabelLarge.get('B01').id, seatByLabelLarge.get('B03').id],
        });
      expect(orphanRes.status).toBe(422);
      expect(orphanRes.body.error.code).toBe('ORPHAN_SEAT_NOT_ALLOWED');

      // 422 SEAT_LIMIT_EXCEEDED: 4 couple seats + 1 standard seat = capacity 9 > 8 in large auditorium
      const overCapSeats = [
        seatByLabelLarge.get('E01').id,
        seatByLabelLarge.get('E02').id,
        seatByLabelLarge.get('E03').id,
        seatByLabelLarge.get('E04').id,
        seatByLabelLarge.get('A01').id,
      ];
      const overCapRes = await request(app)
        .post(`/api/v1/showtimes/${showtimeLargeId}/holds`)
        .send({ seatIds: overCapSeats });
      expect(overCapRes.status).toBe(422);
      expect(overCapRes.body.error.code).toBe('SEAT_LIMIT_EXCEEDED');

      // 422 SEAT_NOT_SELECTABLE: inactive seat A08 in Auditorium #2
      const inactiveSeatRes = await request(app)
        .post(`/api/v1/showtimes/${showtimeLargeId}/holds`)
        .send({ seatIds: [seatByLabelLarge.get('A08').id] });
      expect(inactiveSeatRes.status).toBe(422);
      expect(inactiveSeatRes.body.error.code).toBe('SEAT_NOT_SELECTABLE');

      // 409 SEAT_ALREADY_BOOKED: mark C02 as booked on our isolated showtime and attempt to hold [A01, C02]
      const c02Id = seatByLabelSmall.get('C02').id;
      const now = new Date();
      const [consumedHold] = await testDb('seat_holds')
        .insert({
          showtime_id: showtimeSmallId,
          user_id: null,
          hold_token_hash: hashBookingToken('bk_consumed_for_booked_test'),
          status: 'consumed',
          created_at: now,
          expires_at: new Date(now.getTime() + 420_000),
        })
        .returning(['id']);

      const [confirmedBooking] = await testDb('bookings')
        .insert({
          seat_hold_id: consumedHold.id,
          booking_code: 'TSTBK999',
          user_id: null,
          showtime_id: showtimeSmallId,
          contact_name: 'Test Guest',
          contact_email: 'test@example.test',
          contact_phone: '0901234567',
          status: 'confirmed',
          created_at: now,
          payment_due_at: new Date(now.getTime() + 420_000),
          paid_at: now,
          seats_amount: 160000,
          combos_amount: 0,
          total_amount: 160000,
          refund_status: 'none',
          refunded_amount: 0,
        })
        .returning(['id']);

      await testDb('showtime_seats')
        .where({ showtime_id: showtimeSmallId, seat_id: c02Id })
        .update({ status: 'booked', current_hold_id: null, current_booking_id: confirmedBooking.id });

      const bookedConflict = await request(app)
        .post(`/api/v1/showtimes/${showtimeSmallId}/holds`)
        .send({ seatIds: [seatByLabelSmall.get('A01').id, c02Id] });
      expect(bookedConflict.status).toBe(409);
      expect(bookedConflict.body.error.code).toBe('SEAT_ALREADY_BOOKED');

      // All-or-nothing: A01 was NOT held when C02 failed with SEAT_ALREADY_BOOKED
      const verifyMap = await request(app).get(`/api/v1/showtimes/${showtimeSmallId}/seats`);
      expect(verifyMap.body.data.seats.find((s) => s.label === 'A01').status).toBe('available');
    });
  });
});
