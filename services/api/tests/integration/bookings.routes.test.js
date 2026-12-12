import { createHmac, randomUUID } from 'node:crypto';
import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EmailDeliveryRepository } from '../../src/repositories/email-delivery.repository.js';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { createApp } from '../../src/app.js';

const WEBHOOK_SECRET = 'test-webhook-secret-at-least-32-chars';

function signWebhookPayload(payload, timestampOffsetSec = 0) {
  const rawBody = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000) + timestampOffsetSec);
  const signature = createHmac('sha256', WEBHOOK_SECRET).update(`${timestamp}.${rawBody}`).digest('hex');
  return { rawBody, timestamp, signature };
}

describe('Bookings, payment initiation, and HMAC webhooks (/api/v1/bookings, /api/v1/internal/webhooks/payments)', () => {
  let testDb;
  let app;
  let showtimeId;
  let seatByLabel;
  let customerToken;
  let paymentClient;
  let notificationClient;

  beforeAll(async () => {
    testDb = knex(knexfile.test);
    await testDb.raw('SELECT 1');

    paymentClient = {
      createPayment: vi.fn(async (body) => ({
        id: randomUUID(),
        bookingId: body.bookingId,
        method: body.method,
        totalAmount: body.totalAmount,
        status: 'pending',
        expiresAt: body.expiresAt,
      })),
      createRefund: vi.fn(async (body) => ({
        id: randomUUID(),
        paymentId: body.paymentId,
        totalAmount: body.totalAmount,
        reason: body.reason,
        status: 'pending',
      })),
    };

    notificationClient = {
      sendBookingConfirmation: vi.fn(async () => ({ status: 'accepted', messageId: 'booking-confirmation-test' })),
    };

    app = createApp({
      db: testDb,
      logger: pino({ enabled: false }),
      globalLimiter: (_req, _res, next) => next(),
      authLimiter: (_req, _res, next) => next(),
      paymentClient,
      notificationClient,
      webhookSecret: WEBHOOK_SECRET,
    });

    const loginRes = await request(app).post('/auth/login').send({
      email: 'an@example.test',
      password: 'Cinema@123',
    });
    expect(loginRes.status).toBe(200);
    customerToken = loginRes.body.data.accessToken;

    // Create an isolated on_sale showtime on Auditorium #1 (10 seats: A01..A04, B01..B04, C01..C02)
    const start = new Date(Date.now() + 70 * 86_400_000);
    start.setUTCHours(7, 0, 0, 0);
    const end = new Date(start.getTime() + 125 * 60_000);

    const [st] = await testDb('showtimes')
      .insert({
        movie_id: ID.movie(1),
        auditorium_id: ID.auditorium(1),
        format: '2D',
        starts_at: start,
        ends_at: end,
        status: 'on_sale',
      })
      .returning(['id']);
    showtimeId = st.id;

    const physicalSeats = await testDb('seats').where({ auditorium_id: ID.auditorium(1) }).select('id', 'row_label', 'seat_number');
    await testDb('showtime_seats').insert(
      physicalSeats.map((s) => ({
        showtime_id: showtimeId,
        seat_id: s.id,
        status: 'available',
        current_hold_id: null,
        current_booking_id: null,
      })),
    );
    seatByLabel = new Map(physicalSeats.map((s) => [`${s.row_label}${s.seat_number}`, s.id]));
  });

  afterAll(async () => {
    if (testDb) {
      if (showtimeId) {
        await testDb('showtime_seats')
          .where({ showtime_id: showtimeId })
          .update({ status: 'available', current_hold_id: null, current_booking_id: null });
        await testDb('bookings').where({ showtime_id: showtimeId }).del();
        await testDb('seat_holds').where({ showtime_id: showtimeId }).del();
        await testDb('showtimes').where({ id: showtimeId }).del();
      }
      await testDb('idempotency_keys').where('endpoint', 'like', '%/bookings%').del();
      await testDb.destroy();
    }
  });

  it('completes full customer booking -> payment initiation -> HMAC webhook confirmation -> polling with e-tickets', async () => {
    paymentClient.createPayment.mockClear();
    notificationClient.sendBookingConfirmation.mockClear();

    const holdRes = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ seatIds: [seatByLabel.get('B01'), seatByLabel.get('B02')] });
    expect(holdRes.status).toBe(201);
    expect(holdRes.body.data.bookingToken).toBeNull();
    const holdId = holdRes.body.data.id;

    const idempKey = randomUUID();
    const bookingPayload = {
      holdId,
      contact: {
        fullName: 'Nguyễn Văn An',
        email: 'an@example.test',
        phone: '0900000001',
      },
      combos: [{ comboId: ID.combo(1), quantity: 1 }], // 55,000 VND
      expectedTotalAmount: 245000, // 2 * VIP (95,000) + 55,000
    };

    const createRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', idempKey)
      .send(bookingPayload);

    expect(createRes.status).toBe(201);
    expect(createRes.headers.location).toBe(`/api/v1/bookings/${createRes.body.data.id}`);
    expect(createRes.body.data).toMatchObject({
      status: 'pending_payment',
      seatsAmount: 190000,
      combosAmount: 55000,
      totalAmount: 245000,
      tickets: [],
    });
    const bookingId = createRes.body.data.id;
    const bookingCode = createRes.body.data.bookingCode;
    expect(bookingCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);

    // Idempotent replay with same key & body returns 201 with exact same booking id
    const replayRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', idempKey)
      .send(bookingPayload);
    expect(replayRes.status).toBe(201);
    expect(replayRes.body.data.id).toBe(bookingId);

    // Same key with different payload -> 422 IDEMPOTENCY_KEY_CONFLICT
    const idempConflict = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', idempKey)
      .send({ ...bookingPayload, combos: [] });
    expect(idempConflict.status).toBe(422);
    expect(idempConflict.body.error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    // Different key for same hold -> 409 HOLD_ALREADY_USED
    const secondBooking = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', randomUUID())
      .send(bookingPayload);
    expect(secondBooking.status).toBe(409);
    expect(secondBooking.body.error.code).toBe('HOLD_ALREADY_USED');

    // Initiate payment -> 202 Accepted
    const payKey = randomUUID();
    const payRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', payKey)
      .send({ method: 'mock_card' });
    expect(payRes.status).toBe(202);
    expect(payRes.body.data).toMatchObject({
      bookingId,
      method: 'mock_card',
      status: 'pending',
      totalAmount: 245000,
    });
    const paymentId = payRes.body.data.paymentId;

    // Concurrent/second payment while pending -> 409 PAYMENT_IN_PROGRESS
    const dupPay = await request(app)
      .post(`/api/v1/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({ method: 'mock_wallet' });
    expect(dupPay.status).toBe(409);
    expect(dupPay.body.error.code).toBe('PAYMENT_IN_PROGRESS');

    // Deliver payment.succeeded webhook signed with HMAC-SHA256
    const eventId = randomUUID();
    const webhookPayload = {
      eventId,
      eventType: 'payment.succeeded',
      bookingId,
      paymentId,
      refundId: null,
      totalAmount: 245000,
      failureCode: null,
      occurredAt: new Date().toISOString(),
    };
    const signed = signWebhookPayload(webhookPayload);

    const whRes = await request(app)
      .post('/api/v1/internal/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', signed.timestamp)
      .set('X-Webhook-Signature', signed.signature)
      .send(signed.rawBody);

    expect(whRes.status).toBe(200);
    expect(whRes.body.data).toMatchObject({
      eventId,
      received: true,
      duplicate: false,
      action: 'booking_confirmed',
    });
    expect(notificationClient.sendBookingConfirmation).not.toHaveBeenCalled();
    expect(await testDb('email_deliveries').where({ booking_id: bookingId }).first())
      .toMatchObject({ status: 'pending', attempts: 0 });

    // Duplicate webhook eventId -> 200 duplicate: true, ignored_duplicate
    const whDup = await request(app)
      .post('/api/v1/internal/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', signed.timestamp)
      .set('X-Webhook-Signature', signed.signature)
      .send(signed.rawBody);
    expect(whDup.status).toBe(200);
    expect(whDup.body.data).toMatchObject({
      eventId,
      received: true,
      duplicate: true,
      action: 'ignored_duplicate',
    });

    // Polling GET /api/v1/bookings/:bookingId returns confirmed + 2 issued tickets + Cache-Control: no-store
    const pollRes = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(pollRes.status).toBe(200);
    expect(pollRes.headers['cache-control']).toBe('no-store');
    expect(pollRes.body.data.status).toBe('confirmed');
    expect(pollRes.body.data.tickets).toHaveLength(2);
    expect(pollRes.body.data.tickets.map((t) => t.seatLabel)).toEqual(['B01', 'B02']);
    expect(pollRes.body.data.tickets[0].qrToken).toMatch(/^tk_/);

    const repository = new EmailDeliveryRepository(testDb);
    expect(await repository.getBookingConfirmation(bookingId)).toMatchObject({
      bookingCode: pollRes.body.data.bookingCode,
      seatLabels: ['B01', 'B02'],
      tickets: pollRes.body.data.tickets.map(({ seatLabel, qrToken }) => ({ seatLabel, qrToken })),
    });

    const newerEvent = signWebhookPayload({ ...webhookPayload, eventId: randomUUID() });
    const repeatedPayment = await request(app).post('/api/v1/internal/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', newerEvent.timestamp)
      .set('X-Webhook-Signature', newerEvent.signature)
      .send(newerEvent.rawBody);
    expect(repeatedPayment.status).toBe(200);
    expect(await testDb('bookings').where({ id: bookingId }).first()).toMatchObject({ status: 'confirmed' });
    expect(await testDb('email_deliveries').where({ booking_id: bookingId })).toHaveLength(1);

    // Initiating payment on already confirmed booking -> 409 BOOKING_ALREADY_PAID
    const payAfterConfirm = await request(app)
      .post(`/api/v1/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({ method: 'mock_card' });
    expect(payAfterConfirm.status).toBe(409);
    expect(payAfterConfirm.body.error.code).toBe('BOOKING_ALREADY_PAID');
  });

  it('supports guest checkout (X-Booking-Token) and enforces validation, price check, IDOR, and webhook security', async () => {
    const holdRes = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .send({ seatIds: [seatByLabel.get('A01'), seatByLabel.get('A02')] });
    expect(holdRes.status).toBe(201);
    const { id: holdId, bookingToken } = holdRes.body.data;

    // 401 when missing auth
    const noAuth = await request(app)
      .post('/api/v1/bookings')
      .set('Idempotency-Key', randomUUID())
      .send({
        holdId,
        contact: { fullName: 'Khách', email: 'guest@example.test', phone: '0901234567' },
        combos: [],
      });
    expect(noAuth.status).toBe(401);

    // 400 when Idempotency-Key is missing
    const noIdemp = await request(app)
      .post('/api/v1/bookings')
      .set('X-Booking-Token', bookingToken)
      .send({
        holdId,
        contact: { fullName: 'Khách', email: 'guest@example.test', phone: '0901234567' },
        combos: [],
      });
    expect(noIdemp.status).toBe(400);

    // 404 IDOR when wrong X-Booking-Token is used
    const wrongToken = await request(app)
      .post('/api/v1/bookings')
      .set('X-Booking-Token', 'bk_wrong_token')
      .set('Idempotency-Key', randomUUID())
      .send({
        holdId,
        contact: { fullName: 'Khách', email: 'guest@example.test', phone: '0901234567' },
        combos: [],
      });
    expect(wrongToken.status).toBe(404);

    // 422 COMBO_NOT_AVAILABLE for discontinued combo #4
    const inactiveCombo = await request(app)
      .post('/api/v1/bookings')
      .set('X-Booking-Token', bookingToken)
      .set('Idempotency-Key', randomUUID())
      .send({
        holdId,
        contact: { fullName: 'Khách', email: 'guest@example.test', phone: '0901234567' },
        combos: [{ comboId: ID.combo(4), quantity: 1 }],
      });
    expect(inactiveCombo.status).toBe(422);
    expect(inactiveCombo.body.error.code).toBe('COMBO_NOT_AVAILABLE');

    // 422 COMBO_QUANTITY_EXCEEDED for > 10
    const tooManyCombos = await request(app)
      .post('/api/v1/bookings')
      .set('X-Booking-Token', bookingToken)
      .set('Idempotency-Key', randomUUID())
      .send({
        holdId,
        contact: { fullName: 'Khách', email: 'guest@example.test', phone: '0901234567' },
        combos: [{ comboId: ID.combo(1), quantity: 11 }],
      });
    expect(tooManyCombos.status).toBe(422);
    expect(tooManyCombos.body.error.code).toBe('COMBO_QUANTITY_EXCEEDED');

    // 409 PRICE_CHANGED when client-supplied expectedTotalAmount differs from server calculation
    const priceMismatch = await request(app)
      .post('/api/v1/bookings')
      .set('X-Booking-Token', bookingToken)
      .set('Idempotency-Key', randomUUID())
      .send({
        holdId,
        contact: { fullName: 'Khách', email: 'guest@example.test', phone: '0901234567' },
        combos: [{ comboId: ID.combo(1), quantity: 1 }],
        expectedTotalAmount: 1000,
      });
    expect(priceMismatch.status).toBe(409);
    expect(priceMismatch.body.error.code).toBe('PRICE_CHANGED');

    // Guest booking succeeds (201) and server calculates 2 * 75,000 + 55,000 = 205,000
    const created = await request(app)
      .post('/api/v1/bookings')
      .set('X-Booking-Token', bookingToken)
      .set('Idempotency-Key', randomUUID())
      .send({
        holdId,
        contact: { fullName: 'Khách Vãng Lai', email: 'guest01@example.test', phone: '0901234567' },
        combos: [{ comboId: ID.combo(1), quantity: 1 }],
      });
    expect(created.status).toBe(201);
    expect(created.body.data.totalAmount).toBe(205000);
    const bookingId = created.body.data.id;

    // Webhook security: bad signature -> 401, stale timestamp -> 401
    const sampleEvent = {
      eventId: randomUUID(),
      eventType: 'payment.failed',
      bookingId,
      paymentId: randomUUID(),
      refundId: null,
      totalAmount: 205000,
      failureCode: 'PAYMENT_FAILED',
      occurredAt: new Date().toISOString(),
    };
    const badSig = await request(app)
      .post('/api/v1/internal/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', String(Math.floor(Date.now() / 1000)))
      .set('X-Webhook-Signature', '0'.repeat(64))
      .send(sampleEvent);
    expect(badSig.status).toBe(401);
    expect(badSig.body.error.code).toBe('WEBHOOK_SIGNATURE_INVALID');

    const staleSigned = signWebhookPayload(sampleEvent, -400); // > 5 min old
    const staleRes = await request(app)
      .post('/api/v1/internal/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', staleSigned.timestamp)
      .set('X-Webhook-Signature', staleSigned.signature)
      .send(staleSigned.rawBody);
    expect(staleRes.status).toBe(401);
    expect(staleRes.body.error.code).toBe('WEBHOOK_TIMESTAMP_EXPIRED');

    const failure = signWebhookPayload(sampleEvent);
    const failedPayment = await request(app).post('/api/v1/internal/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', failure.timestamp)
      .set('X-Webhook-Signature', failure.signature)
      .send(failure.rawBody);
    expect(failedPayment.body.data.action).toBe('payment_failed_recorded');
    expect(await testDb('email_deliveries').where({ booking_id: bookingId }).first()).toBeUndefined();

    // Simulate late payment.succeeded after payment_due_at has passed
    paymentClient.createRefund.mockClear();
    const pastDue = new Date(Date.now() - 60_000);
    await testDb('bookings').where({ id: bookingId }).update({ payment_due_at: pastDue });

    const lateEvent = {
      eventId: randomUUID(),
      eventType: 'payment.succeeded',
      bookingId,
      paymentId: randomUUID(),
      refundId: null,
      totalAmount: 205000,
      failureCode: null,
      occurredAt: new Date().toISOString(),
    };
    const lateSigned = signWebhookPayload(lateEvent);
    const lateRes = await request(app)
      .post('/api/v1/internal/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', lateSigned.timestamp)
      .set('X-Webhook-Signature', lateSigned.signature)
      .send(lateSigned.rawBody);

    expect(lateRes.status).toBe(200);
    expect(lateRes.body.data.action).toBe('expired_and_refund_triggered');
    expect(await testDb('email_deliveries').where({ booking_id: bookingId }).first()).toBeUndefined();
    expect(paymentClient.createRefund).toHaveBeenCalledTimes(1);
    expect(paymentClient.createRefund.mock.calls[0][0]).toMatchObject({
      bookingId,
      totalAmount: 205000,
      reason: 'payment_expired',
    });

    // Polling after late webhook: status=expired, tickets=[], refundStatus=pending, seats released
    const expiredPoll = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('X-Booking-Token', bookingToken);
    expect(expiredPoll.status).toBe(200);
    expect(expiredPoll.body.data).toMatchObject({
      status: 'expired',
      tickets: [],
      refundStatus: 'pending',
    });

    const seatMap = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
    expect(seatMap.body.data.seats.find((s) => s.label === 'A01').status).toBe('available');
    expect(seatMap.body.data.seats.find((s) => s.label === 'A02').status).toBe('available');

    // Refund succeeded webhook updates refundStatus & refundedAmount
    const refundEvent = {
      eventId: randomUUID(),
      eventType: 'refund.succeeded',
      bookingId,
      paymentId: lateEvent.paymentId,
      refundId: randomUUID(),
      totalAmount: 205000,
      failureCode: null,
      occurredAt: new Date().toISOString(),
    };
    const refundSigned = signWebhookPayload(refundEvent);
    const refundWhRes = await request(app)
      .post('/api/v1/internal/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('X-Webhook-Timestamp', refundSigned.timestamp)
      .set('X-Webhook-Signature', refundSigned.signature)
      .send(refundSigned.rawBody);
    expect(refundWhRes.status).toBe(200);
    expect(refundWhRes.body.data.action).toBe('refund_succeeded_recorded');

    const finalPoll = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('X-Booking-Token', bookingToken);
    expect(finalPoll.body.data).toMatchObject({
      status: 'expired',
      refundStatus: 'succeeded',
      refundedAmount: 205000,
    });
  });
});
