import knexFactory from 'knex';
import knexfile from '../knexfile.js';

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
      console.log(`[api-migrate] waiting for postgres (${attempt}/${MAX_ATTEMPTS}): ${err.message}`);
      await sleep(RETRY_DELAY_MS);
    }
  }
}

async function main() {
  const knex = knexFactory(config);
  try {
    await waitForDatabase(knex);

    const [batch, migrations] = await knex.migrate.latest();
    console.log(
      migrations.length > 0
        ? `[api-migrate] applied ${migrations.length} migration(s) (batch ${batch}): ${migrations.join(', ')}`
        : '[api-migrate] migrations already up to date',
    );

    const [seeds] = await knex.seed.run();
    const seedNames = seeds.map((s) => s.split(/[\\/]/).pop()).join(', ');
    console.log(`[api-migrate] ran ${seeds.length} seed file(s): ${seedNames}`);
  } finally {
    await knex.destroy();
  }
}

main().catch((err) => {
  console.error('[api-migrate] failed:', err);
  process.exit(1);
});
