import { randomUUID } from 'node:crypto';
import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ID } from '../../db/seed-data/ids.js';
import knexfile from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { signAccessToken } from '../../src/services/auth.service.js';

const path = '/api/v1/me/bookings';
const emptyCustomerId = randomUUID();

describe('customer booking history (SCRUM-39 and SCRUM-40)', () => {
  let db;
  let app;
  let customerToken;

  beforeAll(async () => {
    db = knex(knexfile.test);
    await db('users').insert({
      id: emptyCustomerId,
      email: `history-${emptyCustomerId}@example.test`,
      password_hash: 'unused-by-this-test',
      full_name: 'Empty history fixture',
      role: 'customer',
      status: 'active',
      email_verified_at: new Date(),
    });
    app = createApp({ db, logger: pino({ enabled: false }) });
    customerToken = await signAccessToken({ id: ID.user(1), role: 'customer' });
  });

  afterAll(async () => {
    if (!db) return;
    try {
      await db('users').where({ id: emptyCustomerId }).del();
    } finally {
      await db.destroy();
    }
  });

  function history(token = customerToken, query = {}) {
    return request(app).get(path).set('Authorization', `Bearer ${token}`).query(query);
  }

  it('returns only the current customer’s orders with no contact data or QR credential', async () => {
    const ownRows = await db('bookings').where({ user_id: ID.user(1) })
      .orderBy([{ column: 'created_at', order: 'desc' }, { column: 'id', order: 'desc' }]);
    const response = await history();
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.map((booking) => booking.id)).toEqual(ownRows.map((booking) => booking.id));
    expect(response.body.data.map((booking) => booking.bookingCode)).toEqual(expect.arrayContaining(['CB2N4R8T', 'CB4Q6T2W']));
    expect(response.body.data[0]).toEqual({
      id: ownRows[0].id,
      bookingCode: ownRows[0].booking_code,
      status: ownRows[0].status,
      createdAt: ownRows[0].created_at.toISOString(),
      movieTitle: expect.any(String),
      cinemaName: expect.any(String),
      auditoriumName: expect.any(String),
      startTime: expect.any(String),
      totalAmount: ownRows[0].total_amount,
      seatLabels: expect.arrayContaining([expect.any(String)]),
    });
  });

  it('requires an access token', async () => {
    const response = await request(app).get(path);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('returns an empty list with zero totals for a customer with no bookings', async () => {
    const response = await history(await signAccessToken({ id: emptyCustomerId, role: 'customer' }));
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: [], meta: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } });
  });

  it('returns the same not found envelope for someone else’s booking and a missing booking', async () => {
    const booking = await db('bookings').where({ user_id: ID.user(1) }).first('id');
    const otherCustomer = await signAccessToken({ id: emptyCustomerId, role: 'customer' });

    const owner = await request(app).get(`/api/v1/bookings/${booking.id}`).auth(customerToken, { type: 'bearer' });
    expect(owner.status).toBe(200);
    for (const id of [booking.id, randomUUID()]) {
      const response = await request(app).get(`/api/v1/bookings/${id}`).auth(otherCustomer, { type: 'bearer' });
      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: {
          code: 'NOT_FOUND',
          message: 'Booking not found',
          requestId: response.headers['x-request-id'],
        },
      });
    }
  });

  it('paginates owned bookings without counting guest orders or other customers', async () => {
    const [{ count }] = await db('bookings').where({ user_id: ID.user(1) }).count();
    const first = await history(customerToken, { pageSize: 1 });
    const second = await history(customerToken, { page: 2, pageSize: 1 });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.data).toHaveLength(1);
    expect(second.body.data).toHaveLength(1);
    expect(first.body.data[0].id).not.toBe(second.body.data[0].id);
    expect(second.body.meta).toEqual({ page: 2, pageSize: 1, totalItems: Number(count), totalPages: Number(count) });
  });

  it('rejects users outside the customer role', async () => {
    const response = await history(await signAccessToken({ id: ID.user(3), role: 'staff' }));
    expect(response.status).toBe(403);
  });

  it.each([{ pageSize: 101 }, { page: '9999999999999999' }, { userId: ID.user(7) }])(
    'rejects unsupported or invalid query parameters (%o)', async (query) => {
      expect((await history(customerToken, query)).status).toBe(400);
    },
  );
});
