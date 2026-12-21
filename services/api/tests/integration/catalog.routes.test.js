import { randomUUID } from 'node:crypto';
import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { createApp } from '../../src/app.js';

describe('Catalog public endpoints (/api/v1/cinemas, /api/v1/movies)', () => {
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

  describe('GET /api/v1/cinemas', () => {
    it('returns 200 with paginated active cinemas and city metadata', async () => {
      const res = await request(app).get('/api/v1/cinemas');

      expect(res.status).toBe(200);
      expect(res.headers['x-request-id']).toBeTruthy();
      expect(res.body.meta).toMatchObject({
        page: 1,
        pageSize: 20,
      });
      expect(res.body.meta.totalItems).toBeGreaterThanOrEqual(4);
      expect(res.body.meta.totalPages).toBeGreaterThanOrEqual(1);
      expect(res.body.data.length).toBeGreaterThanOrEqual(4);

      const q1 = res.body.data.find((c) => c.id === ID.cinema(1));
      expect(q1).toEqual({
        id: ID.cinema(1),
        name: 'Cinema Quận 1',
        address: 'Quận 1, TP. Hồ Chí Minh',
        city: 'TP. Hồ Chí Minh',
      });
    });

    it('supports page and pageSize pagination accurately', async () => {
      const page1 = await request(app).get('/api/v1/cinemas?page=1&pageSize=2');
      const page2 = await request(app).get('/api/v1/cinemas?page=2&pageSize=2');

      expect(page1.status).toBe(200);
      expect(page2.status).toBe(200);
      expect(page1.body.data).toHaveLength(2);
      expect(page2.body.data).toHaveLength(2);
      expect(page1.body.data[0].id).not.toBe(page2.body.data[0].id);
      expect(page1.body.meta).toMatchObject({ page: 1, pageSize: 2 });
      expect(page2.body.meta).toMatchObject({ page: 2, pageSize: 2 });
    });

    it('returns 400 VALIDATION_ERROR when pageSize exceeds 100 or page is < 1', async () => {
      const overMax = await request(app).get('/api/v1/cinemas?pageSize=101');
      expect(overMax.status).toBe(400);
      expect(overMax.body.error.code).toBe('VALIDATION_ERROR');
      expect(overMax.body.error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'pageSize' })]),
      );

      const zeroPage = await request(app).get('/api/v1/cinemas?page=0');
      expect(zeroPage.status).toBe(400);
      expect(zeroPage.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 INVALID_QUERY for unknown query parameters', async () => {
      const res = await request(app).get('/api/v1/cinemas?unknown=1');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_QUERY');
    });
  });

  describe('GET /api/v1/movies', () => {
    it('returns 200 with active movies, genres, releaseStatus, and excludes inactive movies', async () => {
      const res = await request(app).get('/api/v1/movies?pageSize=50');

      expect(res.status).toBe(200);
      expect(res.body.meta.page).toBe(1);
      expect(res.body.meta.pageSize).toBe(50);
      expect(res.body.data.length).toBeGreaterThanOrEqual(9);

      const ids = res.body.data.map((m) => m.id);
      expect(ids).toContain(ID.movie(1));
      expect(ids).not.toContain(ID.movie(5)); // Movie #5 is inactive in seed

      const m1 = res.body.data.find((m) => m.id === ID.movie(1));
      expect(m1).toMatchObject({
        id: ID.movie(1),
        title: 'Hành trình giữa các vì sao',
        durationMinutes: 125,
        ageClassification: 'T13',
        releaseStatus: 'now_showing',
      });
      expect(m1.genres.length).toBeGreaterThanOrEqual(2);
      expect(m1.genres[0]).toHaveProperty('id');
      expect(m1.genres[0]).toHaveProperty('name');
    });

    it('supports case-insensitive keyword search (q >= 2 chars) and allow-listed sort (title, -title)', async () => {
      const searchRes = await request(app).get('/api/v1/movies').query({ q: 'hành trình', pageSize: 10 });
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.data.some((m) => m.id === ID.movie(1))).toBe(true);

      const ascRes = await request(app).get('/api/v1/movies?sort=title&pageSize=50');
      const descRes = await request(app).get('/api/v1/movies?sort=-title&pageSize=50');
      expect(ascRes.status).toBe(200);
      expect(descRes.status).toBe(200);
      expect(ascRes.body.data.map((m) => m.id)).toEqual([...descRes.body.data.map((m) => m.id)].reverse());
    });

    it('binds the search text and treats SQL pattern characters as literal title text', async () => {
      const id = randomUUID();
      const title = "L'été 52%_Test";
      await testDb('movies').insert({ id, title, synopsis: 'Catalog fixture', duration_minutes: 90, age_classification: 'P', status: 'active' });
      const queries = [];
      const collectSearch = (query) => {
        if (query.sql.includes('ILIKE')) queries.push(query);
      };
      testDb.on('query', collectSearch);

      try {
        const response = await request(app).get('/api/v1/movies').query({ q: title, sort: 'title' });
        expect(response.status).toBe(200);
        expect(response.body.data.map((movie) => movie.id)).toEqual([id]);
        expect(queries).not.toHaveLength(0);
        for (const query of queries) {
          expect(query.sql).not.toContain(title);
          expect(query.bindings).toContain("%L'été 52\\%\\_Test%");
        }
      } finally {
        testDb.off('query', collectSearch);
        await testDb('movies').where({ id }).del();
      }
    });

    it('filters active movies by releaseStatus (now_showing vs coming_soon) before pagination', async () => {
      const comingSoonId = randomUUID();
      await testDb('movies').insert({
        id: comingSoonId,
        title: 'Phim Sắp Chiếu Thử Nghiệm',
        synopsis: 'Chưa mở bán suất chiếu nào.',
        duration_minutes: 100,
        poster_url: null,
        age_classification: 'P',
        trailer_url: null,
        status: 'active',
      });

      try {
        const comingRes = await request(app).get('/api/v1/movies?releaseStatus=coming_soon&pageSize=50');
        expect(comingRes.status).toBe(200);
        expect(comingRes.body.data.some((m) => m.id === comingSoonId)).toBe(true);
        expect(comingRes.body.data.every((m) => m.releaseStatus === 'coming_soon')).toBe(true);

        const nowRes = await request(app).get('/api/v1/movies?releaseStatus=now_showing&pageSize=50');
        expect(nowRes.status).toBe(200);
        expect(nowRes.body.data.some((m) => m.id === comingSoonId)).toBe(false);
        expect(nowRes.body.data.every((m) => m.releaseStatus === 'now_showing')).toBe(true);
      } finally {
        await testDb('movies').where({ id: comingSoonId }).del();
      }
    });

    it('returns 400 VALIDATION_ERROR when q has fewer than 2 characters', async () => {
      const res = await request(app).get('/api/v1/movies?q=a');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'q' })]),
      );
    });

    it('returns 400 INVALID_QUERY for unsupported sort field or invalid releaseStatus', async () => {
      const badSort = await request(app).get('/api/v1/movies?sort=durationMinutes');
      expect(badSort.status).toBe(400);
      expect(badSort.body.error.code).toBe('INVALID_QUERY');

      const badStatus = await request(app).get('/api/v1/movies?releaseStatus=ended');
      expect(badStatus.status).toBe(400);
      expect(badStatus.body.error.code).toBe('INVALID_QUERY');
    });
  });

  describe('GET /api/v1/movies/:movieId', () => {
    it('returns 200 with full MovieDetail for an active movie', async () => {
      const res = await request(app).get(`/api/v1/movies/${ID.movie(1)}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        id: ID.movie(1),
        title: 'Hành trình giữa các vì sao',
        synopsis: 'Một phi hành đoàn tìm kiếm hành tinh mới.',
        durationMinutes: 125,
        ageClassification: 'T13',
        trailerUrl: 'https://www.youtube.com/watch?v=-HhqsE1gK38',
        status: 'active',
        releaseStatus: 'now_showing',
      });
      expect(Array.isArray(res.body.data.genres)).toBe(true);
      expect(res.body.data.genres.length).toBeGreaterThanOrEqual(2);
    });

    it('returns 400 VALIDATION_ERROR when movieId is not a valid UUID', async () => {
      const res = await request(app).get('/api/v1/movies/not-a-uuid');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: 'movieId' })]),
      );
    });

    it('returns 404 NOT_FOUND when movie does not exist or is inactive', async () => {
      const missingRes = await request(app).get('/api/v1/movies/00000000-0000-4000-8000-000000000999');
      expect(missingRes.status).toBe(404);
      expect(missingRes.body.error.code).toBe('NOT_FOUND');

      const inactiveRes = await request(app).get(`/api/v1/movies/${ID.movie(5)}`);
      expect(inactiveRes.status).toBe(404);
      expect(inactiveRes.body.error.code).toBe('NOT_FOUND');
    });
  });
});
