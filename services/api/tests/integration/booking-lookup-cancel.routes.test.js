import { createHmac, randomUUID } from 'node:crypto';
import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { createApp } from '../../src/app.js';

const WEBHOOK_SECRET = 'test-webhook-secret-at-least-32-chars';

function signWebhookPayload(payload) {
  const rawBody = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', WEBHOOK_SECRET).update(`${timestamp}.${rawBody}`).digest('hex');
  return { rawBody, timestamp, signature };
}

describe('Booking lookup (PII masking) and policy cancellation (/api/v1/bookings/lookup, /cancellation)', () => {
  let testDb;
  let app;
  let testAuditoriumId;
  let farShowtimeId;
  let soonShowtimeId;
  let seatByLabel;
  let customerAnToken;
  let customerMaiToken;
  let paymentClient;

  async function createShowtime(startsAt) {
    const endsAt = new Date(startsAt.getTime() + 125 * 60_000);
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

    const physicalSeats = await testDb('seats').where({ auditorium_id: testAuditoriumId }).select('id', 'row_label', 'seat_number');
    await testDb('showtime_seats').insert(
      physicalSeats.map((s) => ({
        showtime_id: st.id,
        seat_id: s.id,
        status: 'available',
        current_hold_id: null,
        current_booking_id: null,
      })),
    );
    return st.id;
  }

  async function createAndConfirmBooking({ showtimeId, seatLabels, authToken, contact }) {
    const holdReq = request(app).post(`/api/v1/showtimes/${showtimeId}/holds`);
    if (authToken) holdReq.set('Authorization', `Bearer ${authToken}`);
    const holdRes = await holdReq.send({ seatIds: seatLabels.map((l) => seatByLabel.get(l)) });
    expect(holdRes.status).toBe(201);

    const { id: holdId, bookingToken } = holdRes.body.data;
    const bookReq = request(app)
      .post('/api/v1/bookings')
      .set('Idempotency-Key', randomUUID());
    if (authToken) {
      bookReq.set('Authorization', `Bearer ${authToken}`);
    } else {
      bookReq.set('X-Booking-Token', bookingToken);
    }
    const bookRes = await bookReq.send({ holdId, contact, combos: [] });
    expect(bookRes.status).toBe(201);

    const bookingId = bookRes.body.data.id;
    const paymentId = randomUUID();
    const event = {
      eventId: randomUUID(),
      eventType: 'payment.succeeded',
      bookingId,
      paymentId,
      refundId: null,
      totalAmount: bookRes.body.data.totalAmount,
      failureCode: null,
      occurredAt: new Date().toISOString(),
    };
    const signed = signWebhookPayload(event);
    const whRes = await request(app)
      .post('/api/v1/internal/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', signed.timestamp)
      .set('X-Webhook-Signature', signed.signature)
      .send(signed.rawBody);
    expect(whRes.status).toBe(200);

    return { bookingId, bookingCode: bookRes.body.data.bookingCode, bookingToken };
  }

  beforeAll(async () => {
    testDb = knex(knexfile.test);
    await testDb.raw('SELECT 1');

    paymentClient = {
      createPayment: vi.fn(async () => ({ id: randomUUID(), status: 'pending' })),
      createRefund: vi.fn(async (body) => ({
        id: randomUUID(),
        paymentId: body.paymentId,
        totalAmount: body.totalAmount,
        reason: body.reason,
        status: 'pending',
      })),
    };

    app = createApp({
      db: testDb,
      logger: pino({ enabled: false }),
      globalLimiter: (_req, _res, next) => next(),
      authLimiter: (_req, _res, next) => next(),
      lookupLimiter: (_req, _res, next) => next(),
      paymentClient,
      notificationClient: { sendBookingConfirmation: vi.fn(async () => {}) },
      webhookSecret: WEBHOOK_SECRET,
    });

    const loginAn = await request(app).post('/auth/login').send({ email: 'an@example.test', password: 'Cinema@123' });
    customerAnToken = loginAn.body.data.accessToken;
    const loginMai = await request(app).post('/auth/login').send({ email: 'mai@example.test', password: 'Cinema@123' });
    customerMaiToken = loginMai.body.data.accessToken;

    const [aud] = await testDb('auditoriums')
      .insert({
        cinema_id: ID.cinema(1),
        name: `Phòng Test Lookup ${Date.now()}`,
        is_active: true,
      })
      .returning(['id']);
    testAuditoriumId = aud.id;

    const seatDefs = [
      { row_label: 'A', seat_number: '01', row_position: 1, column_position: 1, seat_type: 'standard', capacity: 1 },
      { row_label: 'A', seat_number: '02', row_position: 1, column_position: 2, seat_type: 'standard', capacity: 1 },
      { row_label: 'B', seat_number: '01', row_position: 2, column_position: 1, seat_type: 'vip', capacity: 1 },
      { row_label: 'B', seat_number: '02', row_position: 2, column_position: 2, seat_type: 'vip', capacity: 1 },
      { row_label: 'C', seat_number: '01', row_position: 3, column_position: 1, seat_type: 'couple', capacity: 2 },
      { row_label: 'C', seat_number: '02', row_position: 3, column_position: 3, seat_type: 'couple', capacity: 2 },
    ];
    const insertedSeats = await testDb('seats')
      .insert(seatDefs.map((s) => ({ ...s, auditorium_id: testAuditoriumId, is_active: true })))
      .returning(['id', 'row_label', 'seat_number']);

    seatByLabel = new Map(insertedSeats.map((s) => [`${s.row_label}${s.seat_number}`, s.id]));

    farShowtimeId = await createShowtime(new Date(Date.now() + 80 * 86_400_000)); // > 120 mins away
    soonShowtimeId = await createShowtime(new Date(Date.now() + 60 * 60_000)); // 60 mins away (< 120 min cutoff)
  });

  afterAll(async () => {
    if (!testDb) return;

    try {
      if (testAuditoriumId) {
        // Look up every showtime that references this auditorium instead of relying
        // only on the tracked IDs, so no row can block the auditorium delete.
        const showtimeIds = (
          await testDb('showtimes').where({ auditorium_id: testAuditoriumId }).select('id')
        ).map((row) => row.id);

        if (showtimeIds.length > 0) {
          // Child rows first, parent rows last (foreign key order)
          await testDb('showtime_seats')
            .whereIn('showtime_id', showtimeIds)
            .update({ status: 'available', current_hold_id: null, current_booking_id: null });
          await testDb('bookings').whereIn('showtime_id', showtimeIds).del();
          await testDb('seat_holds').whereIn('showtime_id', showtimeIds).del();
          await testDb('showtimes').whereIn('id', showtimeIds).del();
        }

        // Safe now: no showtime references the auditorium anymore
        await testDb('auditoriums').where({ id: testAuditoriumId }).del();
      }
      await testDb('idempotency_keys').where('endpoint', 'like', '%/bookings%').del();
    } finally {
      // Always release the connection pool, even if cleanup fails
      await testDb.destroy();
    }
  });

  it('POST /api/v1/bookings/lookup masks PII, omits qrToken, enforces anti-enumeration 404, and computes canCancel', async () => {
    const { bookingCode } = await createAndConfirmBooking({
      showtimeId: farShowtimeId,
      seatLabels: ['A01', 'A02'],
      contact: {
        fullName: 'Nguyễn Văn An',
        email: 'guest08@example.test',
        phone: '0901000008',
      },
    });

    const okRes = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: bookingCode.toLowerCase(), email: 'GUEST08@EXAMPLE.TEST' });

    expect(okRes.status).toBe(200);
    expect(okRes.headers['cache-control']).toBe('no-store');
    expect(okRes.body.data).toMatchObject({
      bookingCode,
      status: 'confirmed',
      canCancel: true,
      contact: {
        fullName: 'N***** V** A*',
        email: 'g******@example.test',
        phone: '090****008',
      },
    });
    expect(okRes.body.data.tickets).toEqual([
      { seatLabel: 'A01', status: 'issued' },
      { seatLabel: 'A02', status: 'issued' },
    ]);
    expect(okRes.body.data.tickets[0]).not.toHaveProperty('qrToken');

    // Wrong email or unknown code or pending_payment booking -> identical 404 NOT_FOUND
    const wrongEmail = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode, email: 'other@example.test' });
    expect(wrongEmail.status).toBe(404);
    expect(wrongEmail.body.error.code).toBe('NOT_FOUND');

    const unknownCode = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: 'ZZZZ9999', email: 'guest08@example.test' });
    expect(unknownCode.status).toBe(404);

    // Seeded pending_payment booking CB5R7U3X is ineligible for lookup -> 404 NOT_FOUND
    const pendingLookup = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: 'CB5R7U3X', email: 'mai@example.test' });
    expect(pendingLookup.status).toBe(404);

    // Invalid format -> 400 VALIDATION_ERROR
    const badFormat = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: 'BAD', email: 'not-email' });
    expect(badFormat.status).toBe(400);
    expect(badFormat.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/v1/bookings/cancellation cancels eligible guest booking, releases seats, initiates refund, and enforces idempotency', async () => {
    paymentClient.createRefund.mockClear();
    const { bookingCode } = await createAndConfirmBooking({
      showtimeId: farShowtimeId,
      seatLabels: ['B01', 'B02'],
      contact: {
        fullName: 'Trần Thị Bình',
        email: 'binh.guest@example.test',
        phone: '0902000002',
      },
    });

    const idempKey = randomUUID();
    const cancelRes = await request(app)
      .post('/api/v1/bookings/cancellation')
      .set('Idempotency-Key', idempKey)
      .send({ bookingCode, email: 'binh.guest@example.test' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.headers['cache-control']).toBe('no-store');
    expect(cancelRes.body.data).toMatchObject({
      bookingCode,
      status: 'cancelled',
      refundStatus: 'pending',
      totalAmount: 190000,
    });
    expect(paymentClient.createRefund).toHaveBeenCalledTimes(1);

    // Seats B01 & B02 are released back to available
    const seatMap = await request(app).get(`/api/v1/showtimes/${farShowtimeId}/seats`);
    expect(seatMap.body.data.seats.find((s) => s.label === 'B01').status).toBe('available');
    expect(seatMap.body.data.seats.find((s) => s.label === 'B02').status).toBe('available');

    // Idempotent replay returns same 200 without calling refund again
    const replay = await request(app)
      .post('/api/v1/bookings/cancellation')
      .set('Idempotency-Key', idempKey)
      .send({ bookingCode, email: 'binh.guest@example.test' });
    expect(replay.status).toBe(200);
    expect(paymentClient.createRefund).toHaveBeenCalledTimes(1);

    // Cancelling again with a NEW key returns 422 CANCELLATION_NOT_ALLOWED
    const secondCancel = await request(app)
      .post('/api/v1/bookings/cancellation')
      .set('Idempotency-Key', randomUUID())
      .send({ bookingCode, email: 'binh.guest@example.test' });
    expect(secondCancel.status).toBe(422);
    expect(secondCancel.body.error.code).toBe('CANCELLATION_NOT_ALLOWED');
  });

  it('blocks cancellation within 120 minutes or when a ticket is already used, and supports customer cancellation with IDOR protection', async () => {
    // 1. Booking on showtime starting in 60 minutes (< 120 min cutoff)
    const { bookingCode: soonCode } = await createAndConfirmBooking({
      showtimeId: soonShowtimeId,
      seatLabels: ['A01'],
      contact: {
        fullName: 'Khách Muộn',
        email: 'late.cancel@example.test',
        phone: '0903000003',
      },
    });

    const soonLookup = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: soonCode, email: 'late.cancel@example.test' });
    expect(soonLookup.status).toBe(200);
    expect(soonLookup.body.data.canCancel).toBe(false);

    const soonCancel = await request(app)
      .post('/api/v1/bookings/cancellation')
      .set('Idempotency-Key', randomUUID())
      .send({ bookingCode: soonCode, email: 'late.cancel@example.test' });
    expect(soonCancel.status).toBe(422);
    expect(soonCancel.body.error.code).toBe('CANCELLATION_NOT_ALLOWED');

    // 2. Customer booking with a checked-in (used) ticket -> 422 CANCELLATION_NOT_ALLOWED
    const { bookingId: usedBookingId } = await createAndConfirmBooking({
      showtimeId: farShowtimeId,
      seatLabels: ['C01'],
      authToken: customerAnToken,
      contact: {
        fullName: 'Nguyễn Văn An',
        email: 'an@example.test',
        phone: '0900000001',
      },
    });

    await testDb('tickets')
      .whereIn('booking_seat_id', testDb('booking_seats').where({ booking_id: usedBookingId }).select('id'))
      .update({ status: 'used', checked_in_at: new Date() });

    const usedCancel = await request(app)
      .post(`/api/v1/bookings/${usedBookingId}/cancellation`)
      .set('Authorization', `Bearer ${customerAnToken}`)
      .set('Idempotency-Key', randomUUID());
    expect(usedCancel.status).toBe(422);
    expect(usedCancel.body.error.code).toBe('CANCELLATION_NOT_ALLOWED');

    // 3. Another customer (Mai) trying to cancel An's booking -> IDOR-safe 404 NOT_FOUND
    const idorCancel = await request(app)
      .post(`/api/v1/bookings/${usedBookingId}/cancellation`)
      .set('Authorization', `Bearer ${customerMaiToken}`)
      .set('Idempotency-Key', randomUUID());
    expect(idorCancel.status).toBe(404);
    expect(idorCancel.body.error.code).toBe('NOT_FOUND');

    // 4. Eligible customer cancellation -> 200 OK
    const { bookingId: okBookingId } = await createAndConfirmBooking({
      showtimeId: farShowtimeId,
      seatLabels: ['C02'],
      authToken: customerAnToken,
      contact: {
        fullName: 'Nguyễn Văn An',
        email: 'an@example.test',
        phone: '0900000001',
      },
    });

    const okCustomerCancel = await request(app)
      .post(`/api/v1/bookings/${okBookingId}/cancellation`)
      .set('Authorization', `Bearer ${customerAnToken}`)
      .set('Idempotency-Key', randomUUID());
    expect(okCustomerCancel.status).toBe(200);
    expect(okCustomerCancel.body.data.status).toBe('cancelled');
  });
});