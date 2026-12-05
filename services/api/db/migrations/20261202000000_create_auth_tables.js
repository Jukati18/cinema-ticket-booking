/**
 * Kept for backwards compatibility with environments that already ran SCRUM-21.
 * On fresh databases, `users` and `refresh_tokens` are created in 20261201000003_authentication.js.
 */
export async function up(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pgcrypto');

  if (!(await knex.schema.hasTable('users'))) {
    await knex.schema.createTable('users', (table) => {
      table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      table.string('email', 254).notNullable();
      table.string('password_hash', 255).notNullable();
      table.string('full_name', 120).notNullable();
      table.string('phone', 32).nullable();
      table.enu('role', ['customer', 'staff', 'manager', 'admin'], { useNative: false }).notNullable().defaultTo('customer');
      table.uuid('cinema_id').nullable();
      table.enu('status', ['active', 'locked', 'disabled'], { useNative: false }).notNullable().defaultTo('active');
      table.timestamp('email_verified_at', { useTz: true }).nullable();
      table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
      table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    });
    await knex.raw('CREATE UNIQUE INDEX users_email_lower_unique ON users (lower(email))');
  }

  if (!(await knex.schema.hasTable('refresh_tokens'))) {
    await knex.schema.createTable('refresh_tokens', (table) => {
      table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
      table.uuid('family_id').notNullable();
      table.string('token_hash', 64).notNullable().unique();
      table.timestamp('expires_at', { useTz: true }).notNullable();
      table.timestamp('revoked_at', { useTz: true }).nullable();
      table.string('revoked_reason', 64).nullable();
      table.uuid('replaced_by_id').nullable().references('id').inTable('refresh_tokens').onDelete('SET NULL');
      table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
      table.index(['user_id']);
      table.index(['family_id']);
      table.index(['expires_at']);
    });
  }
}

export async function down() {
  // Tables are dropped by 20261201000003_authentication.js during full rollback.
}
