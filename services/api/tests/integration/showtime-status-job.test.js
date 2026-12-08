import knex from 'knex';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import knexfile from '../../knexfile.js';
import { ID } from '../../db/seed-data/ids.js';
import { startShowtimeStatusJob, transitionShowtimeStatuses } from '../../src/jobs/showtime-status.job.js';

describe('Showtime status transition job (on_sale -> started -> completed)', () => {
  let testDb;
  let testAuditoriumId;
  const createdShowtimeIds = [];

  beforeAll(async () => {
    testDb = knex(knexfile.test);
    await testDb.raw('SELECT 1');

    const [aud] = await testDb('auditoriums')
      .insert({
        cinema_id: ID.cinema(1),
        name: `Phòng Status Job ${Date.now()}`,
        is_active: true,
      })
      .returning(['id']);
    testAuditoriumId = aud.id;
  });

  afterAll(async () => {
    if (testDb) {
      if (createdShowtimeIds.length > 0) {
        await testDb('showtimes').whereIn('id', createdShowtimeIds).del();
      }
      if (testAuditoriumId) {
        await testDb('auditoriums').where({ id: testAuditoriumId }).del();
      }
      await testDb.destroy();
    }
  });

  async function insertShowtime({ offsetHours, durationMinutes = 120, status }) {
    // Use timestamps 30 days in the past so simulated `now` values never affect future seeded showtimes.
    const base = new Date(Date.now() - 30 * 86_400_000);
    const startsAt = new Date(base.getTime() + offsetHours * 3_600_000);
    const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
    const [row] = await testDb('showtimes')
      .insert({
        movie_id: ID.movie(1),
        auditorium_id: testAuditoriumId,
        format: '2D',
        starts_at: startsAt,
        ends_at: endsAt,
        status,
      })
      .returning(['id', 'starts_at', 'ends_at', 'status']);
    createdShowtimeIds.push(row.id);
    return row;
  }

  it('transitions on_sale -> started -> completed and ignores scheduled/future showtimes', async () => {
    const stOnSaleToStart = await insertShowtime({ offsetHours: 0, status: 'on_sale' });
    const stClosedToStart = await insertShowtime({ offsetHours: 3, status: 'closed' });
    const stScheduled = await insertShowtime({ offsetHours: 6, status: 'scheduled' });
    const stFutureOnSale = await insertShowtime({ offsetHours: 9, status: 'on_sale' });

    // t1: 15m after stOnSaleToStart starts -> stOnSaleToStart becomes started
    const t1 = new Date(new Date(stOnSaleToStart.starts_at).getTime() + 15 * 60_000);
    const res1 = await transitionShowtimeStatuses(testDb, { now: t1 });
    expect(res1.started).toBeGreaterThanOrEqual(1);

    const row1 = await testDb('showtimes').where({ id: stOnSaleToStart.id }).first();
    expect(row1.status).toBe('started');

    // t2: 15m after stClosedToStart starts -> stOnSaleToStart becomes completed, stClosedToStart becomes started
    const t2 = new Date(new Date(stClosedToStart.starts_at).getTime() + 15 * 60_000);
    const res2 = await transitionShowtimeStatuses(testDb, { now: t2 });
    expect(res2.started).toBeGreaterThanOrEqual(1);
    expect(res2.completed).toBeGreaterThanOrEqual(1);

    const rowsAfterT2 = await testDb('showtimes')
      .whereIn('id', [stOnSaleToStart.id, stClosedToStart.id, stScheduled.id, stFutureOnSale.id])
      .select('id', 'status');
    const byId = Object.fromEntries(rowsAfterT2.map((r) => [r.id, r.status]));

    expect(byId[stOnSaleToStart.id]).toBe('completed');
    expect(byId[stClosedToStart.id]).toBe('started');
    expect(byId[stScheduled.id]).toBe('scheduled');
    expect(byId[stFutureOnSale.id]).toBe('on_sale');

    // t3: 15m after stScheduled starts -> stClosedToStart becomes completed, stScheduled remains scheduled
    const t3 = new Date(new Date(stScheduled.starts_at).getTime() + 15 * 60_000);
    await transitionShowtimeStatuses(testDb, { now: t3 });
    const rowsAfterT3 = await testDb('showtimes')
      .whereIn('id', [stClosedToStart.id, stScheduled.id, stFutureOnSale.id])
      .select('id', 'status');
    const byIdT3 = Object.fromEntries(rowsAfterT3.map((r) => [r.id, r.status]));
    expect(byIdT3[stClosedToStart.id]).toBe('completed');
    expect(byIdT3[stScheduled.id]).toBe('scheduled');
    expect(byIdT3[stFutureOnSale.id]).toBe('on_sale');
  });

  it('transitions on_sale directly to completed when ends_at has already passed', async () => {
    const stMissed = await insertShowtime({ offsetHours: 12, status: 'on_sale' });
    const afterEnd = new Date(new Date(stMissed.ends_at).getTime() + 60_000);

    const res = await transitionShowtimeStatuses(testDb, { now: afterEnd });
    expect(res.completed).toBeGreaterThanOrEqual(1);

    const row = await testDb('showtimes').where({ id: stMissed.id }).first();
    expect(row.status).toBe('completed');
  });

  it('runs tick and stops cleanly via startShowtimeStatusJob', async () => {
    const stTickTarget = await insertShowtime({ offsetHours: 15, status: 'on_sale' });
    // Note: stTickTarget is in the past (-30d + 15h), so real-time tick() completes it
    const job = startShowtimeStatusJob(testDb, {
      intervalMs: 60_000,
      logger: pino({ level: 'silent' }),
    });
    await expect(job.tick()).resolves.toBeUndefined();
    job.stop();

    const row = await testDb('showtimes').where({ id: stTickTarget.id }).first();
    expect(row.status).toBe('completed');
  });
});
