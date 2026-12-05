/** Authentication tables: users, refresh_tokens, account_tokens. Guests have no user row. */
export async function up(knex) {
  await knex.schema.createTable('users', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('email').notNullable();
    t.text('password_hash').notNullable();
    t.text('full_name').notNullable();
    t.text('phone').nullable();
    t.text('role').notNullable().defaultTo('customer');
    t.uuid('cinema_id').nullable().references('id').inTable('cinemas').onDelete('SET NULL');
    t.text('status').notNullable().defaultTo('active');
    t.timestamp('email_verified_at', { useTz: true }).nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw(`
    ALTER TABLE users
      ADD CONSTRAINT users_role_chk CHECK (role IN ('customer', 'staff', 'manager', 'admin')),
      ADD CONSTRAINT users_status_chk CHECK (status IN ('active', 'locked', 'disabled')),
      ADD CONSTRAINT users_staff_cinema_chk CHECK (role NOT IN ('staff', 'manager') OR cinema_id IS NOT NULL)
  `);
  await knex.raw('CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email))');

  await knex.schema.createTable('refresh_tokens', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.uuid('family_id').notNullable();
    t.text('token_hash').notNullable().unique();
    t.timestamp('expires_at', { useTz: true }).notNullable();
    t.timestamp('revoked_at', { useTz: true }).nullable();
    t.text('revoked_reason').nullable();
    t.uuid('replaced_by_id').nullable().references('id').inTable('refresh_tokens').onDelete('SET NULL');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['user_id']);
    t.index(['family_id']);
    t.index(['expires_at']);
  });

  await knex.schema.createTable('account_tokens', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.text('purpose').notNullable();
    t.text('token_hash').notNullable().unique();
    t.timestamp('expires_at', { useTz: true }).notNullable();
    t.timestamp('used_at', { useTz: true }).nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['user_id', 'purpose']);
  });
  await knex.raw(
    `ALTER TABLE account_tokens ADD CONSTRAINT account_tokens_purpose_chk CHECK (purpose IN ('verify_email', 'reset_password'))`,
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('account_tokens');
  await knex.schema.dropTableIfExists('refresh_tokens');
  await knex.schema.dropTableIfExists('users');
}
