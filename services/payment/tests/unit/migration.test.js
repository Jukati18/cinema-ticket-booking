import { describe, expect, it } from 'vitest';
import { down, up } from '../../db/migrations/20261212000001_create_payment_tables.js';

// Records what the migration asks Knex to do, so no database is needed.
function fakeKnex() {
  const created = [];
  const dropped = [];
  const statements = [];
  const chain = new Proxy(function () {}, { get: () => () => chain, apply: () => chain });
  const table = new Proxy({}, { get: () => () => chain });
  const knex = {
    fn: { now: () => 'now()' },
    raw(sql) {
      statements.push(sql);
      return sql;
    },
    schema: {
      async createTable(name, build) {
        created.push(name);
        build(table);
      },
      async dropTableIfExists(name) {
        dropped.push(name);
      },
    },
  };
  return { knex, created, dropped, statements };
}

describe('payment schema migration', () => {
  it('creates the three payment tables', async () => {
    const { knex, created } = fakeKnex();
    await up(knex);
    expect(created).toEqual(['payments', 'refunds', 'payment_idempotency']);
  });

  it('adds the partial unique indexes that block duplicate payments and refunds', async () => {
    const { knex, statements } = fakeKnex();
    await up(knex);
    const sql = statements.join('\n');
    expect(sql).toContain("payments_one_pending_per_booking_uq ON payments (booking_id) WHERE status = 'pending'");
    expect(sql).toContain("refunds_one_active_per_payment_uq ON refunds (payment_id) WHERE status IN ('pending', 'succeeded')");
  });

  it('drops the tables in foreign key safe order', async () => {
    const { knex, dropped } = fakeKnex();
    await down(knex);
    expect(dropped).toEqual(['payment_idempotency', 'refunds', 'payments']);
  });
});
