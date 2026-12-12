/**
 * Adds nullable `payment_method` column to `bookings` so initiated payment methods
 * (e.g. mock_card, mock_wallet) are persisted and returned instead of hardcoding mock_card.
 */
export async function up(knex) {
  if (!(await knex.schema.hasColumn('bookings', 'payment_method'))) {
    await knex.schema.alterTable('bookings', (t) => {
      t.text('payment_method').nullable();
    });
    await knex.raw(`
      ALTER TABLE bookings
        ADD CONSTRAINT bookings_payment_method_chk
        CHECK (payment_method IS NULL OR payment_method IN ('mock_card', 'mock_wallet'))
    `);
  }
}

export async function down(knex) {
  if (await knex.schema.hasColumn('bookings', 'payment_method')) {
    await knex.raw('ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_payment_method_chk');
    await knex.schema.alterTable('bookings', (t) => {
      t.dropColumn('payment_method');
    });
  }
}
