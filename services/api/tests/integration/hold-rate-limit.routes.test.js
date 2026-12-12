import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { holdRateLimit } from '../../src/middlewares/rate-limit.middleware.js';
import { createApp } from '../../src/app.js';

describe('Anti-ghost-hold protection (rate limit + per-IP active hold cap)', () => {
  let testDb;
  let screenId;
  let showtimeId;
  let seatIds;
  const createdHoldIds = [];

  beforeAll(async () => {
    testDb = knex(knexfile.test);
    await testDb.raw('SELECT 1');

    const [screen] = await testDb('auditoriums')
      .insert({
        cinema_id: ID.cinema(1),
        name: `Hold Limit Screen ${Date.now()}`,
        is_active: true,
      })
      .returning(['id']);
    screenId = screen.id;

    const insertedSeats = await testDb('seats')
      .insert(
        [1, 2, 3, 4, 5].map((num) => ({
          auditorium_id: screenId,
          row_label: 'A',
          seat_number: String(num),
          row_position: 1,
          column_position: num,
          seat_type: 'standard',
          capacity: 1,
          is_active: true,
        })),
      )
      .returning(['id']);
    seatIds = insertedSeats.map((s) => s.id);

    const start = new Date(Date.now() + 48 * 86_400_000);
    const [showtime] = await testDb('showtimes')
      .insert({
        movie_id: ID.movie(1),
        auditorium_id: screenId,
        format: '2D',
        starts_at: start,
        ends_at: new Date(start.getTime() + 120 * 60_000),
        status: 'on_sale',
      })
      .returning(['id']);
    showtimeId = showtime.id;

    await testDb('showtime_seats').insert(
      seatIds.map((seatId) => ({
        showtime_id: showtimeId,
        seat_id: seatId,
        status: 'available',
      })),
    );
  });

  afterAll(async () => {
    if (testDb) {
      if (createdHoldIds.length > 0) {
        await testDb('showtime_seats')
          .whereIn('current_hold_id', createdHoldIds)
          .update({ status: 'available', current_hold_id: null, current_booking_id: null });
        await testDb('seat_holds').whereIn('id', createdHoldIds).del();
      }
      if (showtimeId) {
        await testDb('showtimes').where({ id: showtimeId }).del();
      }
      if (screenId) {
        await testDb('auditoriums').where({ id: screenId }).del();
      }
      await testDb.destroy();
    }
  });

  it('blocks excessive hold requests with 429 RATE_LIMITED via holdRateLimit', async () => {
    const app = createApp({
      db: testDb,
      logger: pino({ enabled: false }),
      globalLimiter: (_req, _res, next) => next(),
      holdLimiter: holdRateLimit({ windowMs: 60_000, limit: 2 }),
      maxActiveHoldsPerIp: 10,
    });

    const first = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .set('X-Forwarded-For', '198.51.100.48')
      .send({ seatIds: [seatIds[0]] });
    expect(first.status).toBe(201);
    createdHoldIds.push(first.body.data.id);

    const second = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .set('X-Forwarded-For', '198.51.100.48')
      .set('X-Booking-Token', first.body.data.bookingToken)
      .send({ seatIds: [seatIds[1]] });
    expect(second.status).toBe(201);
    createdHoldIds.push(second.body.data.id);

    const third = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .set('X-Forwarded-For', '198.51.100.48')
      .set('X-Booking-Token', second.body.data.bookingToken)
      .send({ seatIds: [seatIds[2]] });
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');

    await request(app)
      .delete(`/api/v1/holds/${second.body.data.id}`)
      .set('X-Booking-Token', second.body.data.bookingToken);
  });

  it('caps active guest holds per IP with 429 RATE_LIMITED and allows new hold after release', async () => {
    const app = createApp({
      db: testDb,
      logger: pino({ enabled: false }),
      globalLimiter: (_req, _res, next) => next(),
      holdLimiter: (_req, _res, next) => next(),
      maxActiveHoldsPerIp: 2,
    });

    const h1 = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .set('X-Forwarded-For', '198.51.100.49')
      .send({ seatIds: [seatIds[0]] });
    expect(h1.status).toBe(201);
    createdHoldIds.push(h1.body.data.id);

    const h2 = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .set('X-Forwarded-For', '198.51.100.49')
      .send({ seatIds: [seatIds[1]] });
    expect(h2.status).toBe(201);
    createdHoldIds.push(h2.body.data.id);

    // 3rd anonymous hold from same IP exceeds maxActiveHoldsPerIp=2
    const blocked = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .set('X-Forwarded-For', '198.51.100.49')
      .send({ seatIds: [seatIds[2]] });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    // Releasing one hold frees a slot for this IP
    const rel = await request(app)
      .delete(`/api/v1/holds/${h1.body.data.id}`)
      .set('X-Booking-Token', h1.body.data.bookingToken);
    expect(rel.status).toBe(204);

    const h3 = await request(app)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .set('X-Forwarded-For', '198.51.100.49')
      .send({ seatIds: [seatIds[2]] });
    expect(h3.status).toBe(201);
    createdHoldIds.push(h3.body.data.id);
  });
});
