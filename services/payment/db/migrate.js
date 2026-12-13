import knexFactory from 'knex';
import knexfile from '../knexfile.js';
import { assertNotCoreDatabase } from '../src/config/database-url.js';

const env = process.env.NODE_ENV || 'development';
const config = knexfile[env] || knexfile.development;

const MAX_ATTEMPTS = Number(process.env.DB_WAIT_ATTEMPTS || 30);
const RETRY_DELAY_MS = Number(process.env.DB_WAIT_DELAY_MS || 2000);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForDatabase(knex) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      await knex.raw('SELECT 1');
      return;
    } catch (err) {
      if (attempt === MAX_ATTEMPTS) {
        throw new Error(`Database not ready after ${MAX_ATTEMPTS} attempts: ${err.message}`, { cause: err });
      }
      console.log(`[payment-migrate] waiting for postgres (${attempt}/${MAX_ATTEMPTS}): ${err.message}`);
      await sleep(RETRY_DELAY_MS);
    }
  }
}

async function main() {
  assertNotCoreDatabase(config.connection);
  const knex = knexFactory(config);
  try {
    await waitForDatabase(knex);

    const [batch, migrations] = await knex.migrate.latest();
    console.log(
      migrations.length > 0
        ? `[payment-migrate] applied ${migrations.length} migration(s) (batch ${batch}): ${migrations.join(', ')}`
        : '[payment-migrate] migrations already up to date',
    );
  } finally {
    await knex.destroy();
  }
}

main().catch((err) => {
  console.error('[payment-migrate] failed:', err);
  process.exit(1);
});
