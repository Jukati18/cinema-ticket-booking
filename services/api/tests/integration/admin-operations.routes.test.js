import { randomBytes, randomUUID } from 'node:crypto';
import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ID, sha256 } from '../../db/seed-data/ids.js';
import knexfile from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { signAccessToken } from '../../src/services/auth.service.js';

const api = '/api/v1';
const date = '2032-03-10';
const cinemaA = ID.cinema(1);
const cinemaB = ID.cinema(2);
const adminId = ID.user(5);
const target = { id: randomUUID(), email: `admin-ops-${randomUUID()}@example.test` };
const bookingCode = () => {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from(randomBytes(8), (byte) => alphabet[byte % alphabet.length]).join('');
};

describe('SCRUM-51 admin operations with PostgreSQL', () => {
  let db;
  let app;
  let tokens;
  let showA;
  let showB;
  let showEmpty;
  let soldBooking;
  const showtimeIds = [];
  const auditoriumIds = [];
  const roomsByCinema = new Map();

  async function createIsolatedRoom(cinemaId, name, seatDefs) {
    const [room] = await db('auditoriums').insert({
      cinema_id: cinemaId,
      name: `${name} ${randomUUID().slice(0, 8)}`,
      is_active: true,
    }).returning(['id']);
    auditoriumIds.push(room.id);
    await db('seats').insert(
      seatDefs.map((s) => ({ ...s, auditorium_id: room.id, is_active: true })),
    );
    roomsByCinema.set(cinemaId, room.id);
    return room.id;
  }

  async function createShowtime(cinemaId, movieId, start, duration, seatTypes) {
    const roomId = roomsByCinema.get(cinemaId);
    const [showtime] = await db('showtimes').insert({
      auditorium_id: roomId, movie_id: movieId, format: '2D', starts_at: start,
      ends_at: new Date(Date.parse(start) + duration * 60_000), status: 'on_sale',
    }).returning(['id']);
    showtimeIds.push(showtime.id);
    showtime.seats = [];
    for (const type of seatTypes) {
      const seat = await db('seats').where({ auditorium_id: roomId, seat_type: type, is_active: true })
        .orderBy(['row_position', 'column_position']).first();
      const [showSeat] = await db('showtime_seats').insert({ showtime_id: showtime.id, seat_id: seat.id }).returning('id');
      showtime.seats.push({ ...seat, showtimeSeatId: showSeat.id });
    }
    return showtime;
  }

  async function createBooking(showtime, { status, amount, seats = [], refund = 'none', paid }) {
    const createdAt = new Date('2032-03-09T12:00:00Z');
    const [hold] = await db('seat_holds').insert({
      showtime_id: showtime.id, hold_token_hash: sha256(randomUUID()), status: 'consumed',
      created_at: createdAt, expires_at: new Date(+createdAt + 60_000),
    }).returning(['id']);
    const [booking] = await db('bookings').insert({
      seat_hold_id: hold.id, showtime_id: showtime.id, booking_code: bookingCode(), status,
      contact_name: 'Audience Fixture', contact_email: 'audience@example.test', contact_phone: '0901234567',
      seats_amount: amount, total_amount: amount, created_at: createdAt, payment_due_at: new Date(+createdAt + 60_000),
      paid_at: paid ? createdAt : null, payment_id: paid ? randomUUID() : null,
      cancelled_at: status === 'cancelled' ? createdAt : null,
      refund_status: refund, refunded_amount: refund === 'succeeded' ? amount : 0,
    }).returning(['id', 'booking_code']);
    for (const [index, seat] of seats.entries()) {
      const [bookingSeat] = await db('booking_seats').insert({
        booking_id: booking.id, showtime_seat_id: seat.showtimeSeatId, unit_price: 60_000,
      }).returning(['id']);
      await db('tickets').insert({
        booking_seat_id: bookingSeat.id, qr_token: sha256(randomUUID()),
        status: status === 'cancelled' ? 'cancelled' : index === 0 ? 'used' : 'issued',
        checked_in_at: status === 'confirmed' && index === 0 ? createdAt : null,
      });
    }
    return booking;
  }

  beforeAll(async () => {
    db = knex(knexfile.test);
    app = createApp({
      db, logger: pino({ enabled: false }),
      globalLimiter: (_req, _res, next) => next(),
      authLimiter: (_req, _res, next) => next(),
    });
    const { password_hash } = await db('users').where({ id: ID.user(1) }).first('password_hash');
    await db('users').insert({
      ...target, role: 'customer', full_name: 'Lock Fixture', password_hash, email_verified_at: new Date(),
    });
    tokens = Object.fromEntries(await Promise.all(Object.entries({
      admin: adminId, customer: ID.user(1), staff: ID.user(3), manager: ID.user(4),
    }).map(async ([role, id]) => [role, await signAccessToken({ id, role })])));

    await createIsolatedRoom(cinemaA, 'SCRUM-51 Room A', [
      { row_label: 'A', seat_number: '01', row_position: 1, column_position: 1, seat_type: 'standard', capacity: 1 },
      { row_label: 'B', seat_number: '01', row_position: 2, column_position: 1, seat_type: 'couple', capacity: 2 },
    ]);
    await createIsolatedRoom(cinemaB, 'SCRUM-51 Room B', [
      { row_label: 'A', seat_number: '01', row_position: 1, column_position: 1, seat_type: 'standard', capacity: 1 },
    ]);

    showA = await createShowtime(cinemaA, ID.movie(1), '2032-03-09T17:00:00Z', 110, ['standard', 'couple']);
    showB = await createShowtime(cinemaB, ID.movie(2), '2032-03-10T10:00:00Z', 120, ['standard']);
    showEmpty = await createShowtime(cinemaA, ID.movie(1), '2032-03-10T14:00:00Z', 110, ['standard']);
    await createShowtime(cinemaB, ID.movie(1), '2032-03-10T17:00:00Z', 105, ['standard']);

    soldBooking = await createBooking(showA, { status: 'confirmed', paid: true, amount: 180_000, seats: showA.seats });
    await createBooking(showA, { status: 'cancelled', paid: true, amount: 75_000, seats: [showA.seats[0]], refund: 'succeeded' });
    await createBooking(showA, { status: 'cancelled', paid: true, amount: 60_000, seats: [showA.seats[0]], refund: 'pending' });
    await createBooking(showA, { status: 'expired', amount: 95_000, refund: 'succeeded' });
    await createBooking(showB, { status: 'confirmed', paid: true, amount: 90_000, seats: showB.seats });
  });

  afterAll(async () => {
    if (!db) return;
    try {
      await db('bookings').whereIn('showtime_id', showtimeIds).del();
      await db('seat_holds').whereIn('showtime_id', showtimeIds).del();
      await db('showtimes').whereIn('id', showtimeIds).del();
      if (auditoriumIds.length > 0) {
        await db('auditoriums').whereIn('id', auditoriumIds).del();
      }
      await db('users').where({ id: target.id }).del();
    } finally {
      await db.destroy();
    }
  });

  function get(path, role) {
    const call = request(app).get(`${api}${path}`);
    return role ? call.set('Authorization', `Bearer ${tokens[role]}`) : call;
  }

  function patchUser(id, changes, role = 'admin') {
    return request(app).patch(`${api}/users/${id}`).set('Authorization', `Bearer ${tokens[role]}`).send(changes);
  }

  function loginTarget() {
    return request(app).post('/auth/login').send({ email: target.email, password: 'Cinema@123' });
  }

  function refresh(cookie) {
    return request(app).post('/auth/refresh').set('Cookie', cookie);
  }

  function refreshCookie(response) {
    expect(response.status).toBe(200);
    return response.headers['set-cookie'][0].split(';')[0];
  }

  it('lists paginated sanitized user records only for admins', async () => {
    expect((await get('/users')).status).toBe(401);
    for (const role of ['manager', 'staff', 'customer']) {
      expect((await get('/users', role)).status).toBe(403);
      expect((await patchUser(target.id, { status: 'locked' }, role)).status).toBe(403);
    }
    const response = await get('/users?page=1&pageSize=2', 'admin');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.meta).toMatchObject({ page: 1, pageSize: 2 });
    expect(response.body.data).toHaveLength(2);
    expect(Object.keys(response.body.data[0]).sort()).toEqual(
      ['cinemaId', 'email', 'fullName', 'id', 'phone', 'role', 'status'],
    );
    expect((await get('/users?pageSize=101', 'admin')).status).toBe(400);
  });

  it('prevents self-locking and demotion, and validates assigned cinemas', async () => {
    expect((await patchUser(adminId, { status: 'locked' })).status).toBe(403);
    expect((await patchUser(adminId, { role: 'customer' })).status).toBe(403);
    expect((await patchUser(target.id, { role: 'manager' })).status).toBe(400);
    expect((await patchUser(target.id, { role: 'staff', cinemaId: randomUUID() })).status).toBe(404);
    expect((await patchUser(target.id, { fullName: 'Outside the contract' })).status).toBe(400);
    const staff = await patchUser(target.id, { role: 'staff', cinemaId: cinemaA });
    expect(staff.status).toBe(200);
    expect(staff.body.data).toMatchObject({ id: target.id, role: 'staff', cinemaId: cinemaA });
    const customer = await patchUser(target.id, { role: 'customer' });
    expect(customer.body.data).toMatchObject({ role: 'customer', cinemaId: null });
  });

  it('locks across all sessions even while login and refresh are in progress', async () => {
    const first = await loginTarget();
    const second = await loginTarget();
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const [locked, racingLogin, racingRefresh] = await Promise.all([
      patchUser(target.id, { status: 'locked' }), loginTarget(), refresh(refreshCookie(first)),
    ]);
    expect(locked.status).toBe(200);
    const live = await db('refresh_tokens').where({ user_id: target.id }).whereNull('revoked_at')
      .where('expires_at', '>', db.fn.now());
    expect(live).toEqual([]);
    expect((await loginTarget()).status).toBe(403);
    const unlocked = await patchUser(target.id, { status: 'active' });
    expect(unlocked.body.data.status).toBe('active');
    for (const session of [first, second, racingLogin, racingRefresh].filter((response) => response.status === 200)) {
      expect((await refresh(refreshCookie(session))).status).toBe(401);
    }
    expect((await loginTarget()).status).toBe(200);
  });

  it('revokes a reused refresh token family and preserves an independent session', async () => {
    const original = refreshCookie(await loginTarget());
    const independent = refreshCookie(await loginTarget());
    const replacement = refreshCookie(await refresh(original));

    const reused = await refresh(original);
    expect(reused.status).toBe(401);
    expect(reused.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    expect(reused.body.error.requestId).toBe(reused.headers['x-request-id']);
    expect(reused.headers['set-cookie']).toBeUndefined();

    const revoked = await refresh(replacement);
    expect(revoked.status).toBe(401);
    expect(revoked.body.error.code).toBe('REFRESH_TOKEN_REUSED');
    expect((await refresh(independent)).status).toBe(200);
  });

  it('returns only eligible tickets and masked contact fields within the assigned cinema', async () => {
    const path = `/showtimes/${showA.id}/audience`;
    expect((await get(path, 'customer')).status).toBe(403);
    for (const role of ['staff', 'manager', 'admin']) {
      const response = await get(path, role);
      expect(response.status).toBe(200);
      const { audience } = response.body.data;
      expect(audience).toHaveLength(2);
      expect(audience).toContainEqual({
        ticketId: expect.any(String), seatCode: expect.any(String), seatType: 'standard',
        bookingCode: soldBooking.booking_code, customerName: 'Audience Fixture', maskedPhone: '090****567',
        checkInStatus: 'used', checkedInAt: expect.any(String),
      });
      expect(audience.find(({ seatType }) => seatType === 'couple')).toMatchObject({
        checkInStatus: 'issued', checkedInAt: null,
      });
      expect(response.text).not.toMatch(/0901234567|audience@example|qrToken/);
    }
    const wrongCinema = `/showtimes/${showB.id}/audience`;
    expect((await get(wrongCinema, 'manager')).status).toBe(404);
    expect((await get(wrongCinema, 'staff')).status).toBe(404);
    expect((await get(wrongCinema, 'admin')).status).toBe(200);
    expect((await get(`/showtimes/${randomUUID()}/audience`, 'admin')).status).toBe(404);
    expect((await get(`/showtimes/${showEmpty.id}/audience`, 'manager')).body.data.audience).toEqual([]);
  });

  it('aggregates net revenue once per booking and weights occupancy by seat capacity', async () => {
    const range = `/reports/revenue?fromDate=${date}&toDate=${date}`;
    expect((await get(range, 'staff')).status).toBe(403);
    expect((await get(range, 'customer')).status).toBe(403);
    const response = await get(range, 'admin');
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.data).toMatchObject({
      totalRevenueAmount: 330_000, ticketsSold: 3, occupiedCapacity: 4, totalCapacity: 5, occupancyRate: 80,
      byDay: [{ date, revenueAmount: 330_000, ticketsSold: 3, occupiedCapacity: 4, capacity: 5 }],
    });
    expect(response.body.data.items.map(({ id }) => id)).toEqual([showA.id, showB.id, showEmpty.id]);
    expect(response.body.data.items[0]).toMatchObject({ revenueAmount: 240_000, ticketsSold: 2, capacity: 3 });
    expect(response.body.data.items[2]).toMatchObject({ revenueAmount: 0, ticketsSold: 0, occupancyRate: 0 });
    expect(response.body.data.byMovie).toContainEqual(expect.objectContaining({ movieId: ID.movie(1), revenueAmount: 240_000 }));
    expect(response.body.data.byCinema).toContainEqual(expect.objectContaining({ cinemaId: cinemaB, revenueAmount: 90_000 }));

    const manager = await get(range, 'manager');
    expect(manager.body.data).toMatchObject({ totalRevenueAmount: 240_000, totalCapacity: 4, occupancyRate: 75 });
    expect(manager.body.data.items.every(({ cinemaId }) => cinemaId === cinemaA)).toBe(true);
    expect((await get(`${range}&cinemaId=${cinemaB}`, 'manager')).status).toBe(404);
    const filtered = await get(`${range}&movieId=${ID.movie(2)}&cinemaId=${cinemaB}`, 'admin');
    expect(filtered.body.data.items.map(({ id }) => id)).toEqual([showB.id]);
    expect((await get('/reports/revenue?fromDate=2032-03-11&toDate=2032-03-10', 'admin')).status).toBe(400);
    expect((await get('/reports/revenue?fromDate=2032-02-30', 'admin')).status).toBe(400);
  });
});
