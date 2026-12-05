/**
 * Adds an explicit `city` column to `cinemas` and backfills existing rows from `address`.
 */
export async function up(knex) {
  if (!(await knex.schema.hasColumn('cinemas', 'city'))) {
    await knex.schema.alterTable('cinemas', (t) => {
      t.text('city').nullable();
    });
    await knex.raw(`UPDATE cinemas SET city = btrim(regexp_replace(address, '^.*,', '')) WHERE city IS NULL`);
  }
}

export async function down(knex) {
  if (await knex.schema.hasColumn('cinemas', 'city')) {
    await knex.schema.alterTable('cinemas', (t) => {
      t.dropColumn('city');
    });
  }
}
