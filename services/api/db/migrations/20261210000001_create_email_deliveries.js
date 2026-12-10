export async function up(knex) {
  await knex.schema.createTable('email_deliveries', (table) => {
    table.uuid('booking_id').primary().references('id').inTable('bookings').onDelete('CASCADE');
    table.text('status').notNullable().defaultTo('pending');
    table.integer('attempts').notNullable().defaultTo(0);
    table.timestamp('next_attempt_at', { useTz: true }).defaultTo(knex.fn.now());
    table.timestamp('lease_expires_at', { useTz: true });
    table.text('last_error');
    table.text('message_id');
    table.timestamp('accepted_at', { useTz: true });
    table.check("status IN ('pending', 'processing', 'accepted', 'failed')");
    table.check('attempts BETWEEN 0 AND 4');
    table.index(['status', 'next_attempt_at']);
    table.index(['status', 'lease_expires_at']);
  });
}

export async function down(knex) {
  await knex.schema.dropTable('email_deliveries');
}
