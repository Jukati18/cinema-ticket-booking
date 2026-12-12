/**
 * Adds nullable `client_ip` to `seat_holds` with a partial index on active holds
 * to enforce per-IP active hold caps against ghost-hold spam.
 */
export async function up(knex) {
  if (!(await knex.schema.hasColumn('seat_holds', 'client_ip'))) {
    await knex.schema.alterTable('seat_holds', (t) => {
      t.text('client_ip').nullable();
    });
    await knex.raw(
      `CREATE INDEX IF NOT EXISTS seat_holds_active_client_ip_idx
       ON seat_holds (client_ip, expires_at)
       WHERE status = 'active' AND client_ip IS NOT NULL`,
    );
  }
}

export async function down(knex) {
  if (await knex.schema.hasColumn('seat_holds', 'client_ip')) {
    await knex.raw('DROP INDEX IF EXISTS seat_holds_active_client_ip_idx');
    await knex.schema.alterTable('seat_holds', (t) => {
      t.dropColumn('client_ip');
    });
  }
}
