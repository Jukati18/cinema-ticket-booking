import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { createApp } from '../../src/app.js';

describe('Admin & Manager CRUD endpoints (cinemas, screens, movies, showtimes)', () => {
  let testDb;
  let app;
  let adminToken;
  let managerToken;
  let customerToken;

  const cleanupIds = {
    showtimes: [],
    screens: [],
    movies: [],
    cinemas: [],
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
    app = createApp({
      db: testDb,
      logger: pino({ enabled: false }),
      globalLimiter: (_req, _res, next) => next(),
      authLimiter: (_req, _res, next) => next(),
    });

    adminToken = await loginAs('admin@example.test');
    managerToken = await loginAs('manager@example.test'); // Assigned to Cinema Quận 1 (ID.cinema(1))
    customerToken = await loginAs('an@example.test');
  });

  afterAll(async () => {
    if (testDb) {
      if (cleanupIds.showtimes.length > 0) {
        await testDb('showtimes').whereIn('id', cleanupIds.showtimes).del();
      }
      if (cleanupIds.screens.length > 0) {
        await testDb('auditoriums').whereIn('id', cleanupIds.screens).del();
      }
      if (cleanupIds.movies.length > 0) {
        await testDb('movies').whereIn('id', cleanupIds.movies).del();
      }
      if (cleanupIds.cinemas.length > 0) {
        await testDb('cinemas').whereIn('id', cleanupIds.cinemas).del();
      }
      await testDb.destroy();
    }
  });

  describe('Cinemas CRUD (/api/v1/cinemas)', () => {
    it('GET /api/v1/cinemas/:cinemaId returns 200 on success, 400 on bad UUID, and 404 when missing', async () => {
      const ok = await request(app).get(`/api/v1/cinemas/${ID.cinema(1)}`);
      expect(ok.status).toBe(200);
      expect(ok.body.data).toEqual({
        id: ID.cinema(1),
        name: 'Cinema Quận 1',
        address: 'Quận 1, TP. Hồ Chí Minh',
        city: 'TP. Hồ Chí Minh',
      });

      const bad = await request(app).get('/api/v1/cinemas/not-a-uuid');
      expect(bad.status).toBe(400);
      expect(bad.body.error.code).toBe('VALIDATION_ERROR');

      const missing = await request(app).get('/api/v1/cinemas/00000000-0000-4000-8000-000000000999');
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe('NOT_FOUND');
    });

    it('enforces RBAC and covers create (201/400/409), update (200/400/404/409), and delete (204/404/409)', async () => {
      const unauth = await request(app)
        .post('/api/v1/cinemas')
        .send({ name: 'Cinema Test', address: '123 Lê Lợi', city: 'Đà Nẵng' });
      expect(unauth.status).toBe(401);

      const forbidden = await request(app)
        .post('/api/v1/cinemas')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ name: 'Cinema Test', address: '123 Lê Lợi', city: 'Đà Nẵng' });
      expect(forbidden.status).toBe(403);

      const invalidCreate = await request(app)
        .post('/api/v1/cinemas')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'A', address: '', city: 'Đà Nẵng' });
      expect(invalidCreate.status).toBe(400);
      expect(invalidCreate.body.error.code).toBe('VALIDATION_ERROR');

      const duplicateCreate = await request(app)
        .post('/api/v1/cinemas')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Cinema Quận 1', address: '123 Lê Lợi', city: 'TP. Hồ Chí Minh' });
      expect(duplicateCreate.status).toBe(409);
      expect(duplicateCreate.body.error.code).toBe('CONFLICT');

      const uniqueName = `Cinema Đà Nẵng ${Date.now()}`;
      const created = await request(app)
        .post('/api/v1/cinemas')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: uniqueName, address: '123 Bạch Đằng', city: 'Đà Nẵng' });
      expect(created.status).toBe(201);
      expect(created.headers.location).toBe(`/api/v1/cinemas/${created.body.data.id}`);
      expect(created.body.data).toMatchObject({
        name: uniqueName,
        address: '123 Bạch Đằng',
        city: 'Đà Nẵng',
        isActive: true,
      });
      const cinemaId = created.body.data.id;
      cleanupIds.cinemas.push(cinemaId);

      // PATCH success & error cases
      const updated = await request(app)
        .patch(`/api/v1/cinemas/${cinemaId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ address: '456 Nguyễn Văn Linh', city: 'Đà Nẵng' });
      expect(updated.status).toBe(200);
      expect(updated.body.data.address).toBe('456 Nguyễn Văn Linh');

      const emptyPatch = await request(app)
        .patch(`/api/v1/cinemas/${cinemaId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(emptyPatch.status).toBe(400);

      const conflictPatch = await request(app)
        .patch(`/api/v1/cinemas/${cinemaId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Cinema Quận 7' });
      expect(conflictPatch.status).toBe(409);

      const missingPatch = await request(app)
        .patch('/api/v1/cinemas/00000000-0000-4000-8000-000000000999')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Cinema Mới' });
      expect(missingPatch.status).toBe(404);

      // DELETE 409 when screens exist, 404 when missing, 204 when unused
      const deleteWithScreens = await request(app)
        .delete(`/api/v1/cinemas/${ID.cinema(1)}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteWithScreens.status).toBe(409);
      expect(deleteWithScreens.body.error.code).toBe('CONFLICT');

      const deleteMissing = await request(app)
        .delete('/api/v1/cinemas/00000000-0000-4000-8000-000000000999')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteMissing.status).toBe(404);

      const deleted = await request(app)
        .delete(`/api/v1/cinemas/${cinemaId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleted.status).toBe(204);
      cleanupIds.cinemas = cleanupIds.cinemas.filter((id) => id !== cinemaId);
    });
  });

  describe('Screens CRUD (/api/v1/screens)', () => {
    it('lists and retrieves screens (200) and rejects invalid parameters (400/404)', async () => {
      const listRes = await request(app).get(`/api/v1/screens?cinemaId=${ID.cinema(1)}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.length).toBeGreaterThanOrEqual(2);
      expect(listRes.body.data.every((s) => s.cinemaId === ID.cinema(1))).toBe(true);

      const badList = await request(app).get('/api/v1/screens?cinemaId=invalid-uuid');
      expect(badList.status).toBe(400);

      const detailRes = await request(app).get(`/api/v1/screens/${ID.auditorium(1)}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data).toMatchObject({
        id: ID.auditorium(1),
        cinemaId: ID.cinema(1),
        name: 'Phòng 01',
        totalSeats: 64,
      });
      expect(detailRes.body.data.seats).toHaveLength(64);

      const badDetail = await request(app).get('/api/v1/screens/not-a-uuid');
      expect(badDetail.status).toBe(400);

      const missingDetail = await request(app).get('/api/v1/screens/00000000-0000-4000-8000-000000000999');
      expect(missingDetail.status).toBe(404);
    });

    it('enforces cinema-scoped RBAC and covers create (201/400/404/409), update (200/404/409), and delete (204/404/409)', async () => {
      const customerForbidden = await request(app)
        .post('/api/v1/screens')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ cinemaId: ID.cinema(1), name: 'Phòng VIP' });
      expect(customerForbidden.status).toBe(403);

      // Cross-cinema manager attempt returns IDOR-safe 404
      const crossCinemaCreate = await request(app)
        .post('/api/v1/screens')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ cinemaId: ID.cinema(2), name: 'Phòng VIP' });
      expect(crossCinemaCreate.status).toBe(404);

      // Duplicate seat coordinates -> 400 VALIDATION_ERROR
      const badSeats = await request(app)
        .post('/api/v1/screens')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          cinemaId: ID.cinema(1),
          name: 'Phòng Lỗi',
          seats: [
            { rowLabel: 'A', seatNumber: '01', rowPosition: 1, columnPosition: 1, type: 'standard' },
            { rowLabel: 'A', seatNumber: '02', rowPosition: 1, columnPosition: 1, type: 'vip' },
          ],
        });
      expect(badSeats.status).toBe(400);

      // Duplicate screen name in same cinema -> 409 CONFLICT
      const duplicateScreen = await request(app)
        .post('/api/v1/screens')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ cinemaId: ID.cinema(1), name: 'Phòng 01' });
      expect(duplicateScreen.status).toBe(409);

      const screenName = `Phòng Thử Nghiệm ${Date.now()}`;
      const created = await request(app)
        .post('/api/v1/screens')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          cinemaId: ID.cinema(1),
          name: screenName,
          seats: [
            { rowLabel: 'A', seatNumber: '01', rowPosition: 1, columnPosition: 1, type: 'standard' },
            { rowLabel: 'A', seatNumber: '02', rowPosition: 1, columnPosition: 2, type: 'vip' },
            { rowLabel: 'B', seatNumber: '01', rowPosition: 2, columnPosition: 1, type: 'couple' },
          ],
        });
      expect(created.status).toBe(201);
      expect(created.body.data.totalSeats).toBe(3);
      expect(created.body.data.seats.find((s) => s.type === 'couple').capacity).toBe(2);
      const screenId = created.body.data.id;
      cleanupIds.screens.push(screenId);

      // PATCH 200, 400, 404 (cross-cinema), 409 (duplicate name)
      const updated = await request(app)
        .patch(`/api/v1/screens/${screenId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ name: `${screenName} Updated` });
      expect(updated.status).toBe(200);
      expect(updated.body.data.name).toBe(`${screenName} Updated`);

      const badPatch = await request(app)
        .patch(`/api/v1/screens/${screenId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({});
      expect(badPatch.status).toBe(400);

      const crossCinemaPatch = await request(app)
        .patch(`/api/v1/screens/${ID.auditorium(3)}`) // Cinema 2
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ name: 'Hack' });
      expect(crossCinemaPatch.status).toBe(404);

      const dupPatch = await request(app)
        .patch(`/api/v1/screens/${screenId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ name: 'Phòng 02' });
      expect(dupPatch.status).toBe(409);

      // DELETE 409 when screen has showtimes, 404 cross-cinema, 204 when unused
      const deleteInUse = await request(app)
        .delete(`/api/v1/screens/${ID.auditorium(1)}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(deleteInUse.status).toBe(409);

      const deleteCrossCinema = await request(app)
        .delete(`/api/v1/screens/${ID.auditorium(3)}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(deleteCrossCinema.status).toBe(404);

      const deleted = await request(app)
        .delete(`/api/v1/screens/${screenId}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(deleted.status).toBe(204);
      cleanupIds.screens = cleanupIds.screens.filter((id) => id !== screenId);
    });
  });

  describe('Movies CRUD (/api/v1/movies)', () => {
    it('covers create (201/400/403), update (200/400/404), and delete (204/404/409)', async () => {
      const forbidden = await request(app)
        .post('/api/v1/movies')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ title: 'Phim Mới', durationMinutes: 100 });
      expect(forbidden.status).toBe(403);

      const invalidDuration = await request(app)
        .post('/api/v1/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Phim Lỗi', durationMinutes: 0 });
      expect(invalidDuration.status).toBe(400);

      const invalidGenre = await request(app)
        .post('/api/v1/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Phim Lỗi Thể Loại',
          durationMinutes: 100,
          genreIds: ['00000000-0000-4000-8000-000000000999'],
        });
      expect(invalidGenre.status).toBe(400);

      const created = await request(app)
        .post('/api/v1/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: `Phim Admin Test ${Date.now()}`,
          synopsis: 'Tóm tắt thử nghiệm.',
          durationMinutes: 115,
          ageClassification: 'T13',
          trailerUrl: 'https://www.youtube.com/watch?v=test123',
          genreIds: [ID.genre(1), ID.genre(2)],
        });
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({
        durationMinutes: 115,
        ageClassification: 'T13',
        status: 'active',
        releaseStatus: 'coming_soon',
      });
      expect(created.body.data.genres).toHaveLength(2);
      const movieId = created.body.data.id;
      cleanupIds.movies.push(movieId);

      // PATCH 200, 400, 404
      const updated = await request(app)
        .patch(`/api/v1/movies/${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ durationMinutes: 122, genreIds: [ID.genre(3)] });
      expect(updated.status).toBe(200);
      expect(updated.body.data.durationMinutes).toBe(122);
      expect(updated.body.data.genres).toHaveLength(1);

      const emptyPatch = await request(app)
        .patch(`/api/v1/movies/${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(emptyPatch.status).toBe(400);

      const missingPatch = await request(app)
        .patch('/api/v1/movies/00000000-0000-4000-8000-000000000999')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Không tồn tại' });
      expect(missingPatch.status).toBe(404);

      // DELETE 409 when showtimes exist, 404 when missing, 204 when unused
      const deleteInUse = await request(app)
        .delete(`/api/v1/movies/${ID.movie(1)}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteInUse.status).toBe(409);

      const deleteMissing = await request(app)
        .delete('/api/v1/movies/00000000-0000-4000-8000-000000000999')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteMissing.status).toBe(404);

      const deleted = await request(app)
        .delete(`/api/v1/movies/${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleted.status).toBe(204);
      cleanupIds.movies = cleanupIds.movies.filter((id) => id !== movieId);
    });
  });

  describe('Showtimes CRUD (/api/v1/showtimes)', () => {
    it('auto-generates showtime_seats on create (201) and enforces overlap/RBAC/lifecycle rules (400/404/409/204)', async () => {
      const futureStart = new Date(Date.now() + 45 * 86_400_000);
      futureStart.setUTCHours(3, 0, 0, 0);

      // 400 when endTime <= startTime
      const invalidRange = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          movieId: ID.movie(1),
          auditoriumId: ID.auditorium(1),
          format: '2D',
          startTime: futureStart.toISOString(),
          endTime: futureStart.toISOString(),
        });
      expect(invalidRange.status).toBe(400);

      // 404 when manager schedules in another cinema's auditorium
      const crossCinema = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          movieId: ID.movie(1),
          auditoriumId: ID.auditorium(3), // Cinema 2
          format: '2D',
          startTime: futureStart.toISOString(),
        });
      expect(crossCinema.status).toBe(404);

      // 409 when scheduling an inactive movie
      const inactiveMovie = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          movieId: ID.movie(5), // inactive
          auditoriumId: ID.auditorium(1),
          format: '2D',
          startTime: futureStart.toISOString(),
        });
      expect(inactiveMovie.status).toBe(409);

      // 201 create success + automatic showtime_seats generation
      const created = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          movieId: ID.movie(1),
          auditoriumId: ID.auditorium(1),
          format: '2D',
          startTime: futureStart.toISOString(),
          status: 'scheduled',
        });
      expect(created.status).toBe(201);
      expect(created.body.data).toMatchObject({
        status: 'scheduled',
        format: '2D',
        totalSeats: 64,
        availableSeats: 64,
      });
      const showtimeId = created.body.data.id;
      cleanupIds.showtimes.push(showtimeId);

      // 409 SHOWTIME_OVERLAP when overlapping in same auditorium
      const overlapStart = new Date(futureStart.getTime() + 30 * 60_000);
      const overlapRes = await request(app)
        .post('/api/v1/showtimes')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          movieId: ID.movie(2),
          auditoriumId: ID.auditorium(1),
          format: '2D',
          startTime: overlapStart.toISOString(),
        });
      expect(overlapRes.status).toBe(409);
      expect(overlapRes.body.error.code).toBe('SHOWTIME_OVERLAP');

      // PATCH 200 transition scheduled -> on_sale
      const opened = await request(app)
        .patch(`/api/v1/showtimes/${showtimeId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'on_sale' });
      expect(opened.status).toBe(200);
      expect(opened.body.data.status).toBe('on_sale');

      // PATCH 409 invalid backward transition on_sale -> scheduled
      const backward = await request(app)
        .patch(`/api/v1/showtimes/${showtimeId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ status: 'scheduled' });
      expect(backward.status).toBe(409);

      // PATCH 400 empty body, 404 missing showtime
      const emptyPatch = await request(app)
        .patch(`/api/v1/showtimes/${showtimeId}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({});
      expect(emptyPatch.status).toBe(400);

      const missingPatch = await request(app)
        .patch('/api/v1/showtimes/00000000-0000-4000-8000-000000000999')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'on_sale' });
      expect(missingPatch.status).toBe(404);

      // DELETE 409 on completed showtime, 404 on missing, 204 on unused showtime
      const completedSt = await testDb('showtimes').where({ status: 'completed' }).first();
      const deleteCompleted = await request(app)
        .delete(`/api/v1/showtimes/${completedSt.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteCompleted.status).toBe(409);

      const deleteMissing = await request(app)
        .delete('/api/v1/showtimes/00000000-0000-4000-8000-000000000999')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteMissing.status).toBe(404);

      const deleted = await request(app)
        .delete(`/api/v1/showtimes/${showtimeId}`)
        .set('Authorization', `Bearer ${managerToken}`);
      expect(deleted.status).toBe(204);
      cleanupIds.showtimes = cleanupIds.showtimes.filter((id) => id !== showtimeId);
    });
  });
});
