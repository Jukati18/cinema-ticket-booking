import { randomBytes, randomUUID } from 'node:crypto';
import knex from 'knex';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ID, sha256 } from '../../db/seed-data/ids.js';
import knexfile from '../../knexfile.js';
import { createApp } from '../../src/app.js';
import { signAccessToken } from '../../src/services/auth.service.js';
import { createLogger } from '../../src/utils/logger.js';

const path = '/api/v1/tickets/check-in';
const actors = {
  customer: ID.user(1),
  staff: ID.user(3),
  manager: ID.user(4),
  admin: ID.user(5),
};

describe('POST /api/v1/tickets/check-in', () => {
  let db;
  let app;
  let now;
  let tokens;
  const holdIds = [];
  const bookingIds = [];
  const logger = pino({ enabled: false });

  beforeAll(async () => {
    db = knex(knexfile.test);
    tokens = Object.fromEntries(await Promise.all(Object.entries(actors).map(async ([role, id]) =>
      [role, await signAccessToken({ id, role })],
    )));
  });

  beforeEach(() => {
    app = createApp({ db, logger, checkInNow: () => now });
  });

  afterAll(async () => {
    if (!db) return;
    try {
      await db('bookings').whereIn('id', bookingIds).del();
      await db('seat_holds').whereIn('id', holdIds).del();
    } finally {
      await db.destroy();
    }
  });

  async function createTestTicket({
    cinemaId = ID.cinema(1), ticketStatus = 'issued', bookingStatus = 'confirmed',
  } = {}) {
    const seat = await db('showtime_seats as ss')
      .join('showtimes as st', 'st.id', 'ss.showtime_id')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .join('seats as s', 's.id', 'ss.seat_id')
      .where('a.cinema_id', cinemaId)
      .orderBy('ss.id')
      .first('ss.id', 'ss.showtime_id', 'st.starts_at', 'st.ends_at', 's.row_label', 's.seat_number');
    now = new Date(seat.starts_at);
    const createdAt = new Date(now.getTime() - 60 * 60_000);
    const [hold] = await db('seat_holds').insert({
      showtime_id: seat.showtime_id, status: 'consumed', hold_token_hash: sha256(randomUUID()),
      created_at: createdAt, expires_at: now,
    }).returning('id');
    holdIds.push(hold.id);

    const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const bookingCode = Array.from(randomBytes(8), (value) => alphabet[value % alphabet.length]).join('');
    const [booking] = await db('bookings').insert({
      seat_hold_id: hold.id, showtime_id: seat.showtime_id, booking_code: bookingCode,
      status: bookingStatus, contact_name: 'Check-in fixture', contact_email: 'check-in@example.test',
      contact_phone: '0900000000', seats_amount: 75_000, total_amount: 75_000,
      created_at: createdAt, payment_due_at: now,
      paid_at: bookingStatus === 'confirmed' ? createdAt : null,
    }).returning('id');
    bookingIds.push(booking.id);

    const [bookingSeat] = await db('booking_seats').insert({
      booking_id: booking.id, showtime_seat_id: seat.id, unit_price: 75_000,
    }).returning('id');
    const qrToken = `tk_test_${randomUUID()}`;
    const [ticket] = await db('tickets').insert({
      booking_seat_id: bookingSeat.id, qr_token: qrToken, status: ticketStatus,
      checked_in_at: ticketStatus === 'used' ? createdAt : null,
      checked_in_by: ticketStatus === 'used' ? actors.staff : null,
    }).returning('id');
    return {
      ticketId: ticket.id, qrToken, bookingCode, endsAt: seat.ends_at,
      seatLabel: `${seat.row_label}${seat.seat_number}`,
    };
  }

  function scan(qrToken, role = 'staff', targetApp = app) {
    return request(targetApp).post(path)
      .set('Authorization', `Bearer ${tokens[role]}`)
      .send({ qrToken });
  }

  function readTicket(id) {
    return db('tickets').where({ id }).first();
  }

  it.each(['staff', 'manager'])('checks in a ticket at the assigned cinema as %s', async (role) => {
    const { ticketId, qrToken, bookingCode, seatLabel } = await createTestTicket();
    const response = await scan(qrToken, role);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      data: { ticketId, bookingCode, seatLabel, status: 'used', checkedInAt: now.toISOString() },
    });
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(await readTicket(ticketId)).toMatchObject({
      status: 'used', checked_in_at: now, checked_in_by: actors[role],
    });
  });

  it('requires a valid Bearer JWT', async () => {
    const body = { qrToken: 'tk_does_not_exist' };
    const missing = await request(app).post(path).send(body);
    const invalid = await request(app).post(path).set('Authorization', 'Bearer invalid').send(body);
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('UNAUTHENTICATED');
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe('TOKEN_INVALID');
  });

  it.each(['customer', 'admin'])('denies the %s role', async (role) => {
    const response = await scan('tk_does_not_exist', role);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('returns the same 404 for an unknown QR and a ticket at a different cinema', async () => {
    const { ticketId, qrToken } = await createTestTicket({ cinemaId: ID.cinema(2) });
    const outside = await scan(qrToken).set('X-Request-Id', 'check-in-not-found-test');
    const unknown = await scan('tk_does_not_exist').set('X-Request-Id', 'check-in-not-found-test');
    expect(outside.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(outside.body).toEqual(unknown.body);
    expect(outside.body.error.code).toBe('NOT_FOUND');
    expect(await readTicket(ticketId)).toMatchObject({ status: 'issued', checked_in_at: null, checked_in_by: null });
  });

  it.each(['used', 'cancelled'])('does not change a %s ticket', async (ticketStatus) => {
    const { ticketId, qrToken } = await createTestTicket({ ticketStatus });
    const priorTicket = await readTicket(ticketId);
    const response = await scan(qrToken);
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('TICKET_ALREADY_USED');
    expect(await readTicket(ticketId)).toEqual(priorTicket);
  });

  it('rejects an issued ticket whose booking is unconfirmed', async () => {
    const { ticketId, qrToken } = await createTestTicket({ bookingStatus: 'pending_payment' });
    const response = await scan(qrToken);
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('TICKET_NOT_ELIGIBLE');
    expect(await readTicket(ticketId)).toMatchObject({ status: 'issued', checked_in_at: null, checked_in_by: null });
  });

  it('rejects check-in at the showtime end', async () => {
    const { ticketId, qrToken, endsAt } = await createTestTicket();
    now = endsAt;
    const response = await scan(qrToken);
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('CHECK_IN_WINDOW_CLOSED');
    expect(await readTicket(ticketId)).toMatchObject({ status: 'issued', checked_in_at: null, checked_in_by: null });
  });

  it('records only one concurrent scan and preserves the first operator and timestamp', async () => {
    const { ticketId, qrToken } = await createTestTicket();
    const roles = ['staff', 'manager'];
    const replies = await Promise.all(roles.map((role) => scan(qrToken, role)));
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 422]);
    const winner = replies.findIndex((reply) => reply.status === 200);
    expect(replies[1 - winner].body.error.code).toBe('TICKET_ALREADY_USED');
    const initialRecord = await readTicket(ticketId);
    expect(initialRecord).toMatchObject({
      status: 'used', checked_in_by: actors[roles[winner]], checked_in_at: now,
    });
    now = new Date(now.getTime() + 60_000);
    const duplicate = await scan(qrToken, roles[1 - winner]);
    expect(duplicate.status).toBe(422);
    expect(await readTicket(ticketId)).toEqual(initialRecord);
  });

  it('limits each operator separately and reports when to retry', async () => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      expect((await scan('tk_does_not_exist')).status).toBe(404);
    }
    const limited = await scan('tk_does_not_exist');
    expect(limited.status).toBe(429);
    expect(limited.body.error).toMatchObject({
      code: 'RATE_LIMITED', requestId: limited.headers['x-request-id'],
    });
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect((await scan('tk_does_not_exist', 'manager')).status).toBe(404);
  });

  it('keeps the presented QR out of validation responses and failure logs', async () => {
    const qrToken = 'tk_test_log_placeholder';
    const logs = [];
    const captureApp = createApp({
      db,
      logger: createLogger({ write: (message) => logs.push(message) }),
      checkInService: {
        findTicketScope: async () => { throw new Error(`Database error containing ${qrToken}`); },
      },
    });
    const invalid = await scan(qrToken, 'staff', captureApp).send({ cinemaId: ID.cinema(1) });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.requestId).toBe(invalid.headers['x-request-id']);
    const failed = await scan(qrToken, 'staff', captureApp);
    expect(failed.status).toBe(500);
    expect(failed.body.error.code).toBe('INTERNAL_ERROR');
    expect(logs.join('')).toContain('Ticket check-in failed unexpectedly');
    expect(logs.join('') + invalid.text + failed.text).not.toContain(qrToken);
  });
});
