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

describe('Scrum 48 — Core admin endpoints, screen seats, bookings list, includeInactive, paymentMethod', () => {
  let testDb;
  let app;
  let adminToken;
  let managerToken;
  let staffToken;
  let customerToken;

  const cleanupIds = {
    bookings: [],
    holds: [],
    showtimes: [],
    screens: [],
    movies: [],
    genres: [],
    cinemas: [],
    combos: [],
  };

  async function loginAs(email) {
    const res = await request(app).post('/auth/login').send({
      email,
      password: 'Cinema@123',
    });
    expect(res.status).toBe(200);
    return res.body.data.accessToken;
  }

  beforeAll(async () => {
    testDb = knex(knexfile.test);
    await testDb.raw('SELECT 1');

    const paymentClient = {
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
        status: 'succeeded',
      })),
    };

    const notificationClient = {
      sendBookingConfirmation: vi.fn().mockResolvedValue(undefined),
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

    adminToken = await loginAs('admin@example.test');
    managerToken = await loginAs('manager@example.test'); // Cinema 1
    staffToken = await loginAs('staff@example.test');
    customerToken = await loginAs('an@example.test');
  });

  afterAll(async () => {
    if (testDb) {
      if (cleanupIds.bookings.length > 0) {
        await testDb('showtime_seats')
          .whereIn('current_booking_id', cleanupIds.bookings)
          .update({ status: 'available', current_hold_id: null, current_booking_id: null });
        await testDb('bookings').whereIn('id', cleanupIds.bookings).del();
      }
      if (cleanupIds.holds.length > 0) {
        await testDb('showtime_seats')
          .whereIn('current_hold_id', cleanupIds.holds)
          .update({ status: 'available', current_hold_id: null, current_booking_id: null });
        await testDb('seat_holds').whereIn('id', cleanupIds.holds).del();
      }
      if (cleanupIds.showtimes.length > 0) {
        await testDb('showtimes').whereIn('id', cleanupIds.showtimes).del();
      }
      if (cleanupIds.screens.length > 0) {
        await testDb('auditoriums').whereIn('id', cleanupIds.screens).del();
      }
      if (cleanupIds.movies.length > 0) {
        await testDb('movies').whereIn('id', cleanupIds.movies).del();
      }
      if (cleanupIds.genres.length > 0) {
        await testDb('genres').whereIn('id', cleanupIds.genres).del();
      }
      if (cleanupIds.cinemas.length > 0) {
        await testDb('cinemas').whereIn('id', cleanupIds.cinemas).del();
      }
      if (cleanupIds.combos.length > 0) {
        await testDb('combos').whereIn('id', cleanupIds.combos).del();
      }
      await testDb.destroy();
    }
  });

  describe('Genres CRUD (/api/v1/genres)', () => {
    it('supports GET list/detail, POST, PATCH, DELETE and enforces 400/401/403/404/409', async () => {
      // Public list + pagination
      const listRes = await request(app).get('/api/v1/genres?page=1&pageSize=10');
      expect(listRes.status).toBe(200);
      expect(Array.isArray(listRes.body.data)).toBe(true);
      expect(listRes.body.meta.page).toBe(1);

      // 400 on invalid query
      const badQuery = await request(app).get('/api/v1/genres?unknownParam=1');
      expect(badQuery.status).toBe(400);

      // 401 / 403 on POST
      const unauth = await request(app).post('/api/v1/genres').send({ name: 'Scrum48 Genre' });
      expect(unauth.status).toBe(401);

      const asCustomer = await request(app)
        .post('/api/v1/genres')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ name: 'Scrum48 Genre' });
      expect(asCustomer.status).toBe(403);

      const asManager = await request(app)
        .post('/api/v1/genres')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ name: 'Scrum48 Genre' });
      expect(asManager.status).toBe(403);

      // 400 invalid body
      const badBody = await request(app)
        .post('/api/v1/genres')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: '' });
      expect(badBody.status).toBe(400);

      // 201 create
      const uniqueName = `Scrum48-Genre-${Date.now()}`;
      const createRes = await request(app)
        .post('/api/v1/genres')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: uniqueName });
      expect(createRes.status).toBe(201);
      const genreId = createRes.body.data.id;
      cleanupIds.genres.push(genreId);

      // 409 duplicate name (case-insensitive)
      const dupCreate = await request(app)
        .post('/api/v1/genres')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: uniqueName.toLowerCase() });
      expect(dupCreate.status).toBe(409);
      expect(dupCreate.body.error.code).toBe('CONFLICT');

      // 200 GET detail & 404 missing
      const getRes = await request(app).get(`/api/v1/genres/${genreId}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.data).toEqual({ id: genreId, name: uniqueName });

      const missingGet = await request(app).get('/api/v1/genres/00000000-0000-4000-8000-000000000999');
      expect(missingGet.status).toBe(404);

      // 200 PATCH & 404
      const renamed = `${uniqueName}-Renamed`;
      const patchRes = await request(app)
        .patch(`/api/v1/genres/${genreId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: renamed });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.name).toBe(renamed);

      const missingPatch = await request(app)
        .patch('/api/v1/genres/00000000-0000-4000-8000-000000000999')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Anything' });
      expect(missingPatch.status).toBe(404);

      // Create a movie attached to this genre -> DELETE must return 409 CONFLICT
      const movieRes = await request(app)
        .post('/api/v1/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: `Genre Test Movie ${Date.now()}`,
          durationMinutes: 100,
          genreIds: [genreId],
        });
      expect(movieRes.status).toBe(201);
      const movieId = movieRes.body.data.id;
      cleanupIds.movies.push(movieId);

      const blockedDelete = await request(app)
        .delete(`/api/v1/genres/${genreId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(blockedDelete.status).toBe(409);
      expect(blockedDelete.body.error.code).toBe('CONFLICT');

      // Detach movie -> DELETE succeeds with 204
      await request(app)
        .patch(`/api/v1/movies/${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ genreIds: [] });

      const delRes = await request(app)
        .delete(`/api/v1/genres/${genreId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(204);
    });
  });

  describe('Screen seats update (PUT /api/v1/screens/:screenId/seats)', () => {
    it('updates seat type and maintenance status, enforces RBAC/scopeToCinema, and rejects 409 on active holds/bookings', async () => {
      // Create a screen in Cinema 1
      const screenRes = await request(app)
        .post('/api/v1/screens')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          cinemaId: ID.cinema(1),
          name: `Scrum48 Screen ${Date.now()}`,
          seats: [
            { rowLabel: 'A', seatNumber: '1', rowPosition: 1, columnPosition: 1, type: 'standard' },
            { rowLabel: 'A', seatNumber: '2', rowPosition: 1, columnPosition: 2, type: 'standard' },
          ],
        });
      expect(screenRes.status).toBe(201);
      const screenId = screenRes.body.data.id;
      cleanupIds.screens.push(screenId);
      const [seat1, seat2] = screenRes.body.data.seats;

      // Create a screen in Cinema 2 for scopeToCinema check
      const screen2Res = await request(app)
        .post('/api/v1/screens')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          cinemaId: ID.cinema(2),
          name: `Scrum48 Screen C2 ${Date.now()}`,
          seats: [{ rowLabel: 'A', seatNumber: '1', rowPosition: 1, columnPosition: 1, type: 'standard' }],
        });
      expect(screen2Res.status).toBe(201);
      const screen2Id = screen2Res.body.data.id;
      cleanupIds.screens.push(screen2Id);

      // 401 unauthenticated
      const unauth = await request(app)
        .put(`/api/v1/screens/${screenId}/seats`)
        .send({ seats: [{ id: seat1.id, type: 'vip' }] });
      expect(unauth.status).toBe(401);

      // 403 customer & staff
      const asCustomer = await request(app)
        .put(`/api/v1/screens/${screenId}/seats`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ seats: [{ id: seat1.id, type: 'vip' }] });
      expect(asCustomer.status).toBe(403);

      const asStaff = await request(app)
        .put(`/api/v1/screens/${screenId}/seats`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ seats: [{ id: seat1.id, type: 'vip' }] });
      expect(asStaff.status).toBe(403);

      // 404 manager accessing Cinema 2 screen
      const crossCinema = await request(app)
        .put(`/api/v1/screens/${screen2Id}/seats`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ seats: [{ id: screen2Res.body.data.seats[0].id, isActive: false }] });
      expect(crossCinema.status).toBe(404);

      // 400 seat does not belong to screen
      const foreignSeat = await request(app)
        .put(`/api/v1/screens/${screenId}/seats`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ seats: [{ id: screen2Res.body.data.seats[0].id, isActive: false }] });
      expect(foreignSeat.status).toBe(400);

      // 200 manager updates own cinema's seats
      const updateRes = await request(app)
        .put(`/api/v1/screens/${screenId}/seats`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          seats: [
            { id: seat1.id, type: 'couple', isActive: true },
            { id: seat2.id, isActive: false },
          ],
        });
      expect(updateRes.status).toBe(200);
      const updatedSeat1 = updateRes.body.data.seats.find((s) => s.id === seat1.id);
      const updatedSeat2 = updateRes.body.data.seats.find((s) => s.id === seat2.id);
      expect(updatedSeat1.type).toBe('couple');
      expect(updatedSeat1.capacity).toBe(2);
      expect(updatedSeat2.isActive).toBe(false);

      // Re-activate seat2 and create an on_sale showtime + hold on seat1 -> 409 CONFLICT
      await request(app)
        .put(`/api/v1/screens/${screenId}/seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: [{ id: seat2.id, isActive: true }] });

      const start = new Date(Date.now() + 24 * 60 * 60_000);
      const showtimeRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          movieId: ID.movie(1),
          auditoriumId: screenId,
          format: '2D',
          startTime: start.toISOString(),
          status: 'on_sale',
        });
      expect(showtimeRes.status).toBe(201);
      const showtimeId = showtimeRes.body.data.id;
      cleanupIds.showtimes.push(showtimeId);

      const holdRes = await request(app)
        .post(`/api/v1/showtimes/${showtimeId}/holds`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ seatIds: [seat1.id] });
      expect(holdRes.status).toBe(201);
      cleanupIds.holds.push(holdRes.body.data.id);

      // Modifying held seat1 -> 409
      const conflictRes = await request(app)
        .put(`/api/v1/screens/${screenId}/seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: [{ id: seat1.id, isActive: false }] });
      expect(conflictRes.status).toBe(409);
      expect(conflictRes.body.error.code).toBe('CONFLICT');

      // Modifying unheld seat2 while passing seat1 unchanged -> 200
      const partialRes = await request(app)
        .put(`/api/v1/screens/${screenId}/seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          seats: [
            { id: seat1.id, type: 'couple', isActive: true },
            { id: seat2.id, isActive: false },
          ],
        });
      expect(partialRes.status).toBe(200);
    });
  });

  describe('includeInactive=true and inactive detail access', () => {
    it('supports includeInactive=true for admin/manager on cinemas, movies, screens, combos and hides from public/customer', async () => {
      const cinemaRes = await request(app)
        .post('/api/v1/cinemas')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Inactive Cinema ${Date.now()}`,
          address: '123 Test St, TP. Hồ Chí Minh',
          city: 'TP. Hồ Chí Minh',
          isActive: false,
        });
      expect(cinemaRes.status).toBe(201);
      const inactiveCinemaId = cinemaRes.body.data.id;
      cleanupIds.cinemas.push(inactiveCinemaId);

      const movieRes = await request(app)
        .post('/api/v1/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: `Inactive Movie ${Date.now()}`,
          durationMinutes: 90,
          status: 'inactive',
        });
      expect(movieRes.status).toBe(201);
      const inactiveMovieId = movieRes.body.data.id;
      cleanupIds.movies.push(inactiveMovieId);

      const screenRes = await request(app)
        .post('/api/v1/screens')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          cinemaId: ID.cinema(1),
          name: `Inactive Screen ${Date.now()}`,
          isActive: false,
          seats: [],
        });
      expect(screenRes.status).toBe(201);
      const inactiveScreenId = screenRes.body.data.id;
      cleanupIds.screens.push(inactiveScreenId);

      const comboRes = await request(app)
        .post('/api/v1/combos')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Inactive Combo ${Date.now()}`,
          priceAmount: 55000,
          isActive: false,
        });
      expect(comboRes.status).toBe(201);
      const inactiveComboId = comboRes.body.data.id;
      cleanupIds.combos.push(inactiveComboId);

      // Invalid boolean -> 400
      const badBool = await request(app)
        .get('/api/v1/cinemas?includeInactive=yes')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(badBool.status).toBe(400);

      // Public / customer cannot see inactive records even with includeInactive=true
      for (const [path, id] of [
        ['/api/v1/cinemas', inactiveCinemaId],
        ['/api/v1/movies', inactiveMovieId],
        ['/api/v1/screens', inactiveScreenId],
        ['/api/v1/combos', inactiveComboId],
      ]) {
        const listCust = await request(app)
          .get(`${path}?includeInactive=true&pageSize=100`)
          .set('Authorization', `Bearer ${customerToken}`);
        expect(listCust.status).toBe(200);
        expect(listCust.body.data.some((item) => item.id === id)).toBe(false);

        const detailPublic = await request(app).get(`${path}/${id}`);
        expect(detailPublic.status).toBe(404);
      }

      // Admin/Manager with includeInactive=true sees inactive records and can fetch details
      for (const [path, id] of [
        ['/api/v1/cinemas', inactiveCinemaId],
        ['/api/v1/movies', inactiveMovieId],
        ['/api/v1/screens', inactiveScreenId],
        ['/api/v1/combos', inactiveComboId],
      ]) {
        const listAdmin = await request(app)
          .get(`${path}?includeInactive=true&pageSize=100`)
          .set('Authorization', `Bearer ${adminToken}`);
        expect(listAdmin.status).toBe(200);
        expect(listAdmin.body.data.some((item) => item.id === id)).toBe(true);

        const detailManager = await request(app)
          .get(`${path}/${id}`)
          .set('Authorization', `Bearer ${managerToken}`);
        expect(detailManager.status).toBe(200);
        expect(detailManager.body.data.id).toBe(id);
      }
    });
  });

  describe('GET /api/v1/bookings and paymentMethod persistence', () => {
    it('persists paymentMethod (mock_wallet) and supports admin/manager GET /bookings with filters, search, and scopeToCinema', async () => {
      // Create a dedicated screen & future on_sale showtime at Cinema 1
      const bookingScreenRes = await request(app)
        .post('/api/v1/screens')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          cinemaId: ID.cinema(1),
          name: `Scrum48 Booking Screen ${Date.now()}`,
          seats: [
            { rowLabel: 'A', seatNumber: '1', rowPosition: 1, columnPosition: 1, type: 'standard' },
            { rowLabel: 'A', seatNumber: '2', rowPosition: 1, columnPosition: 2, type: 'standard' },
          ],
        });
      expect(bookingScreenRes.status).toBe(201);
      cleanupIds.screens.push(bookingScreenRes.body.data.id);

      const futureShowtimeStart = new Date(Date.now() + 46 * 86_400_000);
      futureShowtimeStart.setUTCHours(4, 0, 0, 0);
      const createdShowtimeRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          movieId: ID.movie(1),
          auditoriumId: bookingScreenRes.body.data.id,
          format: '2D',
          startTime: futureShowtimeStart.toISOString(),
          status: 'on_sale',
        });
      expect(createdShowtimeRes.status).toBe(201);
      const showtimeId = createdShowtimeRes.body.data.id;
      cleanupIds.showtimes.push(showtimeId);

      const seatMapRes = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
      expect(seatMapRes.status).toBe(200);
      const freeSeat = seatMapRes.body.data.seats.find((s) => s.status === 'available' && s.type === 'standard');
      expect(freeSeat).toBeTruthy();

      const holdRes = await request(app)
        .post(`/api/v1/showtimes/${showtimeId}/holds`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ seatIds: [freeSeat.id] });
      expect(holdRes.status).toBe(201);
      cleanupIds.holds.push(holdRes.body.data.id);

      const uniqueEmail = `scrum48-${Date.now()}@example.test`;
      const bookingRes = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({
          holdId: holdRes.body.data.id,
          contact: { fullName: 'Scrum 48 Tester', email: uniqueEmail, phone: '0901234567' },
        });
      expect(bookingRes.status).toBe(201);
      const bookingId = bookingRes.body.data.id;
      const bookingCode = bookingRes.body.data.bookingCode;
      cleanupIds.bookings.push(bookingId);

      // Initiate payment with mock_wallet
      const payRes = await request(app)
        .post(`/api/v1/bookings/${bookingId}/payments`)
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({ method: 'mock_wallet' });
      expect(payRes.status).toBe(202);
      expect(payRes.body.data.method).toBe('mock_wallet');

      // Pending detail returns mock_wallet
      const pendingDetail = await request(app)
        .get(`/api/v1/bookings/${bookingId}`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(pendingDetail.status).toBe(200);
      expect(pendingDetail.body.data.payment.method).toBe('mock_wallet');

      // Confirm via webhook -> detail still returns mock_wallet
      const webhookPayload = {
        eventId: randomUUID(),
        eventType: 'payment.succeeded',
        bookingId,
        paymentId: payRes.body.data.paymentId,
        refundId: null,
        totalAmount: bookingRes.body.data.totalAmount,
        failureCode: null,
        occurredAt: new Date().toISOString(),
      };
      const signed = signWebhookPayload(webhookPayload);
      const whRes = await request(app)
        .post('/api/v1/internal/webhooks/payments')
        .set('X-Webhook-Timestamp', signed.timestamp)
        .set('X-Webhook-Signature', signed.signature)
        .set('Content-Type', 'application/json')
        .send(signed.rawBody);
      expect(whRes.status).toBe(200);

      const confirmedDetail = await request(app)
        .get(`/api/v1/bookings/${bookingId}`)
        .set('Authorization', `Bearer ${customerToken}`);
      expect(confirmedDetail.status).toBe(200);
      expect(confirmedDetail.body.data.status).toBe('confirmed');
      expect(confirmedDetail.body.data.payment.method).toBe('mock_wallet');

      // GET /api/v1/bookings RBAC
      expect((await request(app).get('/api/v1/bookings')).status).toBe(401);
      expect(
        (await request(app).get('/api/v1/bookings').set('Authorization', `Bearer ${customerToken}`)).status,
      ).toBe(403);
      expect(
        (await request(app).get('/api/v1/bookings').set('Authorization', `Bearer ${staffToken}`)).status,
      ).toBe(403);

      // Validation 400
      expect(
        (
          await request(app)
            .get('/api/v1/bookings?status=bogus')
            .set('Authorization', `Bearer ${adminToken}`)
        ).status,
      ).toBe(400);

      // Search by bookingCode & email
      const byCode = await request(app)
        .get(`/api/v1/bookings?q=${bookingCode}&status=confirmed`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byCode.status).toBe(200);
      expect(byCode.body.data).toHaveLength(1);
      expect(byCode.body.data[0].paymentMethod).toBe('mock_wallet');

      const byEmail = await request(app)
        .get(`/api/v1/bookings?q=${encodeURIComponent(uniqueEmail)}&showtimeId=${showtimeId}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(byEmail.status).toBe(200);
      expect(byEmail.body.data).toHaveLength(1);
      expect(byEmail.body.data[0].id).toBe(bookingId);

      // Manager scopeToCinema -> 404 for another cinema
      const otherCinema = await request(app)
        .get(`/api/v1/bookings?cinemaId=${ID.cinema(2)}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(otherCinema.status).toBe(404);
    });
  });
});
