import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { createApp } from '../../src/app.js';

function vietnamDateOf(isoString) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(isoString));
}

function vietnamHourOf(isoString) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date(isoString));
  return Number(parts.find((p) => p.type === 'hour').value);
}

describe('Showtimes public endpoints (/api/v1/showtimes)', () => {
  let testDb;
  let app;

  beforeAll(async () => {
    testDb = knex(knexfile.test);
    await testDb.raw('SELECT 1');
    app = createApp({
      db: testDb,
      logger: pino({ enabled: false }),
      globalLimiter: (_req, _res, next) => next(),
    });
  });

  afterAll(async () => {
    if (testDb) await testDb.destroy();
  });

  describe('GET /api/v1/showtimes', () => {
    it('returns 200 with paginated on_sale showtimes sorted by startTime ascending by default', async () => {
      const res = await request(app).get('/api/v1/showtimes?pageSize=25');

      expect(res.status).toBe(200);
      expect(res.headers['x-request-id']).toBeTruthy();
      expect(res.body.meta.page).toBe(1);
      expect(res.body.meta.pageSize).toBe(25);
      expect(res.body.meta.totalItems).toBeGreaterThan(25);
      expect(res.body.data).toHaveLength(25);

      for (let i = 0; i < res.body.data.length; i++) {
        const item = res.body.data[i];
        expect(item.status).toBe('on_sale');
        expect(item.movie).toHaveProperty('id');
        expect(item.movie).toHaveProperty('title');
        expect(item.cinema).toHaveProperty('id');
        expect(item.auditorium).toHaveProperty('id');
        expect(['2D', '3D', 'IMAX']).toContain(item.format);
        expect(item.priceFromAmount).toBeGreaterThan(0);
        expect(item.availableSeats).toBeGreaterThanOrEqual(0);
        if (i > 0) {
          expect(Date.parse(item.startTime)).toBeGreaterThanOrEqual(Date.parse(res.body.data[i - 1].startTime));
        }
      }
    });

    it('filters by movieId, cinemaId, Vietnam calendar date, comma-separated format, timeSlot, and status', async () => {
      const sampleRes = await request(app).get('/api/v1/showtimes?pageSize=50');
      const sample = sampleRes.body.data[0];
      const targetDate = vietnamDateOf(sample.startTime);

      const filtered = await request(app).get('/api/v1/showtimes').query({
        movieId: sample.movie.id,
        cinemaId: sample.cinema.id,
        date: targetDate,
        format: '2D,3D,IMAX',
        pageSize: 50,
      });

      expect(filtered.status).toBe(200);
      expect(filtered.body.data.length).toBeGreaterThanOrEqual(1);
      for (const item of filtered.body.data) {
        expect(item.movie.id).toBe(sample.movie.id);
        expect(item.cinema.id).toBe(sample.cinema.id);
        expect(vietnamDateOf(item.startTime)).toBe(targetDate);
      }

      // Verify timeSlot boundaries in Asia/Ho_Chi_Minh
      for (const [slot, checkHour] of [
        ['morning', (h) => h < 12],
        ['afternoon', (h) => h >= 12 && h <= 16],
        ['evening', (h) => h >= 17 && h <= 21],
        ['night', (h) => h >= 22],
      ]) {
        const slotRes = await request(app).get('/api/v1/showtimes').query({ timeSlot: slot, pageSize: 20 });
        expect(slotRes.status).toBe(200);
        expect(slotRes.body.data.length).toBeGreaterThan(0);
        for (const st of slotRes.body.data) {
          expect(checkHour(vietnamHourOf(st.startTime))).toBe(true);
        }
      }

      // Verify status=completed returns completed showtimes
      const completedRes = await request(app).get('/api/v1/showtimes?status=completed&pageSize=10');
      expect(completedRes.status).toBe(200);
      expect(completedRes.body.data.length).toBeGreaterThan(0);
      expect(completedRes.body.data.every((st) => st.status === 'completed')).toBe(true);
    });

    it('supports allow-listed sorting (-priceFromAmount,startTime) and pagination', async () => {
      const descPrice = await request(app).get('/api/v1/showtimes?sort=-priceFromAmount,startTime&pageSize=50');
      expect(descPrice.status).toBe(200);
      expect(descPrice.body.data.length).toBeGreaterThan(1);

      for (let i = 1; i < descPrice.body.data.length; i++) {
        const prev = descPrice.body.data[i - 1];
        const curr = descPrice.body.data[i];
        expect(curr.priceFromAmount).toBeLessThanOrEqual(prev.priceFromAmount);
        if (curr.priceFromAmount === prev.priceFromAmount) {
          expect(Date.parse(curr.startTime)).toBeGreaterThanOrEqual(Date.parse(prev.startTime));
        }
      }

      const page1 = await request(app).get('/api/v1/showtimes?page=1&pageSize=5');
      const page2 = await request(app).get('/api/v1/showtimes?page=2&pageSize=5');
      expect(page1.status).toBe(200);
      expect(page2.status).toBe(200);
      expect(page1.body.data).toHaveLength(5);
      expect(page2.body.data).toHaveLength(5);
      expect(page1.body.data[0].id).not.toBe(page2.body.data[0].id);
    });

    it('returns 400 VALIDATION_ERROR for invalid UUID, impossible date, or pageSize > 100', async () => {
      const badUuid = await request(app).get('/api/v1/showtimes?movieId=invalid-uuid');
      expect(badUuid.status).toBe(400);
      expect(badUuid.body.error.code).toBe('VALIDATION_ERROR');

      const badDate = await request(app).get('/api/v1/showtimes?date=2026-02-30');
      expect(badDate.status).toBe(400);
      expect(badDate.body.error.code).toBe('VALIDATION_ERROR');

      const badPageSize = await request(app).get('/api/v1/showtimes?pageSize=101');
      expect(badPageSize.status).toBe(400);
      expect(badPageSize.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 INVALID_QUERY for non-allow-listed sort, invalid format, or invalid timeSlot', async () => {
      const badSort = await request(app).get('/api/v1/showtimes?sort=endTime');
      expect(badSort.status).toBe(400);
      expect(badSort.body.error.code).toBe('INVALID_QUERY');

      const badFormat = await request(app).get('/api/v1/showtimes?format=2D,4DX');
      expect(badFormat.status).toBe(400);
      expect(badFormat.body.error.code).toBe('INVALID_QUERY');

      const badSlot = await request(app).get('/api/v1/showtimes?timeSlot=midnight');
      expect(badSlot.status).toBe(400);
      expect(badSlot.body.error.code).toBe('INVALID_QUERY');
    });
  });

  describe('GET /api/v1/showtimes/:showtimeId', () => {
    it('returns 200 with ShowtimeDetail including cinema city/address, seatPrices, and seat counts', async () => {
      const listRes = await request(app).get(`/api/v1/showtimes?cinemaId=${ID.cinema(1)}&pageSize=1`);
      const targetId = listRes.body.data[0].id;

      const res = await request(app).get(`/api/v1/showtimes/${targetId}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        id: targetId,
        cinema: {
          id: ID.cinema(1),
          name: 'Cinema Quận 1',
          address: 'Quận 1, TP. Hồ Chí Minh',
          city: 'TP. Hồ Chí Minh',
        },
        status: 'on_sale',
      });
      expect(res.body.data.seatPrices.map((p) => p.seatType)).toEqual(['standard', 'vip', 'couple']);
      expect(res.body.data.totalSeats).toBeGreaterThanOrEqual(res.body.data.availableSeats);
      expect(res.body.data.totalSeats).toBeGreaterThan(0);
    });

    it('returns 400 VALIDATION_ERROR when showtimeId is malformed', async () => {
      const res = await request(app).get('/api/v1/showtimes/not-a-uuid');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 404 NOT_FOUND when showtime does not exist', async () => {
      const res = await request(app).get('/api/v1/showtimes/00000000-0000-4000-8000-000000000999');
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });
});
