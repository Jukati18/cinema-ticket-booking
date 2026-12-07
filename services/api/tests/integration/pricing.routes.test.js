import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { createApp } from '../../src/app.js';

describe('Ticket prices and snack combos endpoints (/api/v1/combos, /api/v1/ticket-prices)', () => {
  let testDb;
  let app;
  let adminToken;
  let customerToken;
  const createdComboIds = [];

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
    customerToken = await loginAs('an@example.test');
  });

  afterAll(async () => {
    if (testDb) {
      if (createdComboIds.length > 0) {
        await testDb('combos').whereIn('id', createdComboIds).del();
      }
      // Ensure 2D standard seed price is restored to 75000
      await testDb('ticket_prices')
        .where({ format: '2D', seat_type: 'standard' })
        .update({ amount: 75000, is_active: true });
      await testDb.destroy();
    }
  });

  describe('Combos public & admin CRUD (/api/v1/combos)', () => {
    it('GET /api/v1/combos lists active combos only with pagination meta and rejects invalid queries (400)', async () => {
      const res = await request(app).get('/api/v1/combos');
      expect(res.status).toBe(200);
      expect(res.body.meta).toMatchObject({ page: 1, pageSize: 20 });
      expect(res.body.data.length).toBeGreaterThanOrEqual(3);

      const ids = res.body.data.map((c) => c.id);
      expect(ids).toContain(ID.combo(1));
      expect(ids).not.toContain(ID.combo(4)); // Discontinued combo #4 excluded from public list

      const c1 = res.body.data.find((c) => c.id === ID.combo(1));
      expect(c1).toEqual({
        id: ID.combo(1),
        name: 'Combo đơn',
        description: '1 bắp vừa + 1 nước',
        priceAmount: 55000,
      });

      const badPageSize = await request(app).get('/api/v1/combos?pageSize=101');
      expect(badPageSize.status).toBe(400);
      expect(badPageSize.body.error.code).toBe('VALIDATION_ERROR');

      const badQuery = await request(app).get('/api/v1/combos?extra=1');
      expect(badQuery.status).toBe(400);
      expect(badQuery.body.error.code).toBe('INVALID_QUERY');
    });

    it('GET /api/v1/combos/:comboId returns 200 for active combo, 400 on bad UUID, and 404 for inactive/missing', async () => {
      const ok = await request(app).get(`/api/v1/combos/${ID.combo(1)}`);
      expect(ok.status).toBe(200);
      expect(ok.body.data).toMatchObject({
        id: ID.combo(1),
        name: 'Combo đơn',
        priceAmount: 55000,
      });

      const bad = await request(app).get('/api/v1/combos/not-a-uuid');
      expect(bad.status).toBe(400);

      const inactive = await request(app).get(`/api/v1/combos/${ID.combo(4)}`);
      expect(inactive.status).toBe(404);
    });

    it('enforces admin RBAC and covers create (201/400/409), update (200/404/409), and delete (204/404/409)', async () => {
      const unauth = await request(app)
        .post('/api/v1/combos')
        .send({ name: 'Combo Mới', priceAmount: 65000 });
      expect(unauth.status).toBe(401);

      const forbidden = await request(app)
        .post('/api/v1/combos')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ name: 'Combo Mới', priceAmount: 65000 });
      expect(forbidden.status).toBe(403);

      const negativePrice = await request(app)
        .post('/api/v1/combos')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Combo Âm', priceAmount: -1000 });
      expect(negativePrice.status).toBe(400);

      const duplicate = await request(app)
        .post('/api/v1/combos')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Combo đơn', priceAmount: 60000 });
      expect(duplicate.status).toBe(409);

      const uniqueName = `Combo Lễ Hội ${Date.now()}`;
      const created = await request(app)
        .post('/api/v1/combos')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: uniqueName, description: null, priceAmount: 99000 });
      expect(created.status).toBe(201);
      expect(created.headers.location).toBe(`/api/v1/combos/${created.body.data.id}`);
      expect(created.body.data).toMatchObject({
        name: uniqueName,
        description: null, // Never empty string per OpenAPI frozen conventions
        priceAmount: 99000,
        isActive: true,
      });
      const comboId = created.body.data.id;
      createdComboIds.push(comboId);

      // PATCH 200, 400, 404, 409
      const updated = await request(app)
        .patch(`/api/v1/combos/${comboId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ description: '2 bắp phô mai + 2 trà đào', priceAmount: 109000 });
      expect(updated.status).toBe(200);
      expect(updated.body.data).toMatchObject({
        description: '2 bắp phô mai + 2 trà đào',
        priceAmount: 109000,
      });

      const emptyPatch = await request(app)
        .patch(`/api/v1/combos/${comboId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(emptyPatch.status).toBe(400);

      const dupPatch = await request(app)
        .patch(`/api/v1/combos/${comboId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Combo đôi' });
      expect(dupPatch.status).toBe(409);

      const missingPatch = await request(app)
        .patch('/api/v1/combos/00000000-0000-4000-8000-000000000999')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ priceAmount: 70000 });
      expect(missingPatch.status).toBe(404);

      // DELETE 409 when combo has booking_combos rows, 404 when missing, 204 when unused
      const usedBookingCombo = await testDb('booking_combos').first();
      if (usedBookingCombo) {
        const deleteInUse = await request(app)
          .delete(`/api/v1/combos/${usedBookingCombo.combo_id}`)
          .set('Authorization', `Bearer ${adminToken}`);
        expect(deleteInUse.status).toBe(409);
      }

      const deleteMissing = await request(app)
        .delete('/api/v1/combos/00000000-0000-4000-8000-000000000999')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteMissing.status).toBe(404);

      const deleted = await request(app)
        .delete(`/api/v1/combos/${comboId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleted.status).toBe(204);
      const idx = createdComboIds.indexOf(comboId);
      if (idx !== -1) createdComboIds.splice(idx, 1);
    });
  });

  describe('Ticket Prices public & admin management (/api/v1/ticket-prices)', () => {
    it('lists and filters ticket price rules (200) and rejects invalid filters (400)', async () => {
      const allRes = await request(app).get('/api/v1/ticket-prices');
      expect(allRes.status).toBe(200);
      expect(allRes.body.data).toHaveLength(9);

      const filtered = await request(app).get('/api/v1/ticket-prices?format=IMAX&seatType=couple');
      expect(filtered.status).toBe(200);
      expect(filtered.body.data).toHaveLength(1);
      expect(filtered.body.data[0]).toMatchObject({
        format: 'IMAX',
        seatType: 'couple',
        priceAmount: 310000,
        isActive: true,
      });

      const badFormat = await request(app).get('/api/v1/ticket-prices?format=4DX');
      expect(badFormat.status).toBe(400);
      expect(badFormat.body.error.code).toBe('INVALID_QUERY');
    });

    it('enforces admin RBAC and updates ticket prices via PUT /ticket-prices and PATCH /ticket-prices/:priceId', async () => {
      const forbidden = await request(app)
        .put('/api/v1/ticket-prices')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ prices: [{ format: '2D', seatType: 'standard', priceAmount: 80000 }] });
      expect(forbidden.status).toBe(403);

      // Duplicate (format, seatType) in same bulk payload -> 400 VALIDATION_ERROR
      const dupPayload = await request(app)
        .put('/api/v1/ticket-prices')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          prices: [
            { format: '2D', seatType: 'standard', priceAmount: 80000 },
            { format: '2D', seatType: 'standard', priceAmount: 85000 },
          ],
        });
      expect(dupPayload.status).toBe(400);

      const upserted = await request(app)
        .put('/api/v1/ticket-prices')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          prices: [{ format: '2D', seatType: 'standard', priceAmount: 80000, isActive: true }],
        });
      expect(upserted.status).toBe(200);
      expect(upserted.body.data[0]).toMatchObject({
        format: '2D',
        seatType: 'standard',
        priceAmount: 80000,
      });

      const priceId = upserted.body.data[0].id;

      // PATCH single rule back to 75000
      const patched = await request(app)
        .patch(`/api/v1/ticket-prices/${priceId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ priceAmount: 75000 });
      expect(patched.status).toBe(200);
      expect(patched.body.data.priceAmount).toBe(75000);

      const missingPatch = await request(app)
        .patch('/api/v1/ticket-prices/00000000-0000-4000-8000-000000000999')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ priceAmount: 75000 });
      expect(missingPatch.status).toBe(404);
    });
  });
});
