import knex from 'knex';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexfile from '../../knexfile.js';
import { deliverNextBookingEmail } from '../../src/jobs/booking-email.job.js';
import { EmailDeliveryRepository } from '../../src/repositories/email-delivery.repository.js';

describe('booking email deliveries (PostgreSQL)', () => {
  let database;
  beforeAll(() => { database = knex(knexfile.test); });
  afterAll(async () => { await database?.destroy(); });

  function withDelivery(test) {
    return database.transaction(async (trx) => {
      const { id } = await trx('bookings').where({ booking_code: 'CB7K3M9P', status: 'confirmed' }).first('id');
      // Isolate the queue from other integration suites while retaining real booking and ticket data.
      await trx.raw('CREATE TEMP TABLE email_deliveries (LIKE public.email_deliveries INCLUDING ALL) ON COMMIT DROP');
      let time = new Date('2026-12-10T10:00:00.000Z');
      const clock = () => time;
      const advance = (ms) => { time = new Date(time.getTime() + ms); };
      await trx('email_deliveries').insert({ booking_id: id, next_attempt_at: clock() });
      const repository = new EmailDeliveryRepository(trx);
      const tick = (result) => deliverNextBookingEmail(repository, {
        async sendBookingConfirmation(payload) {
          expect(payload.tickets).toHaveLength(2);
          return result;
        },
      }, { clock });
      const delivery = () => trx('email_deliveries').where({ booking_id: id }).first();
      await test({ repository, tick, delivery, clock, advance, booking: () => trx('bookings').where({ id }).first() });
    });
  }

  it('persists the temporary failure and accepts a later retry', () => withDelivery(async ({ tick, delivery, clock, advance }) => {
    await tick({ status: 'retry', code: 'NOTIFICATION_HTTP_502' });
    expect(await delivery()).toMatchObject({ status: 'pending', attempts: 1, next_attempt_at: new Date(+clock() + 30_000) });
    expect(await tick({ status: 'accepted', messageId: 'm1' })).toBe(false);
    advance(30_000);
    await tick({ status: 'accepted', messageId: 'm1' });
    expect(await delivery()).toMatchObject({ status: 'accepted', attempts: 2, last_error: null, accepted_at: clock(), message_id: 'm1' });
  }));

  it('backs off for 30s, 2m and 10m, then stops at four attempts', () => withDelivery(async ({ tick, delivery, clock, advance, booking }) => {
    const failure = { status: 'retry', code: 'NOTIFICATION_UNREACHABLE' };
    for (const delay of [30_000, 120_000, 600_000]) {
      await tick(failure);
      expect(await delivery()).toMatchObject({ status: 'pending', next_attempt_at: new Date(+clock() + delay) });
      advance(delay);
    }
    await tick(failure);
    expect(await delivery()).toMatchObject({ status: 'failed', attempts: 4, next_attempt_at: null });
    expect(await tick(failure)).toBe(false);
    expect(await booking()).toMatchObject({ status: 'confirmed' });
  }));

  it('stops after a permanent rejection', () => withDelivery(async ({ tick, delivery, booking }) => {
    await tick({ status: 'rejected', code: 'NOTIFICATION_HTTP_401' });
    expect(await delivery()).toMatchObject({ status: 'failed', attempts: 1, next_attempt_at: null, last_error: 'NOTIFICATION_HTTP_401' });
    expect(await booking()).toMatchObject({ status: 'confirmed' });
  }));

  it('recovers an abandoned lease and ignores the previous worker’s result', () => withDelivery(async ({ repository, clock, advance }) => {
    const first = await repository.claim(clock());
    expect(first.attempts).toBe(1);
    expect(await repository.claim(clock())).toBeNull();
    advance(30_000);
    expect((await repository.claim(clock())).attempts).toBe(2);
    expect(await repository.finish(first, { status: 'accepted' })).toBe(0);
  }));

  it('marks an abandoned fourth attempt as failed when its lease expires', () => withDelivery(async ({ repository, clock, advance, delivery }) => {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      expect((await repository.claim(clock())).attempts).toBe(attempt);
      advance(30_000);
    }
    expect(await repository.claim(clock())).toBeNull();
    expect(await delivery()).toMatchObject({ status: 'failed', attempts: 4, last_error: 'LEASE_EXPIRED' });
  }));
});
