import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDatabaseUrl } from './src/config/database-url.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../.env');
const hasDatabaseUrl = process.env.PAYMENT_DATABASE_URL || process.env.DATABASE_URL;

if (!hasDatabaseUrl && fs.existsSync(rootEnvPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnvPath);
}

// DB_SSL=true enables TLS for managed PostgreSQL (Render, DigitalOcean).
const databaseUrl = resolveDatabaseUrl();
const connection = process.env.DB_SSL === 'true'
  ? { connectionString: databaseUrl, ssl: { rejectUnauthorized: false } }
  : databaseUrl;

const base = {
  client: 'pg',
  connection,
  pool: {
    min: 0,
    max: Number(process.env.DB_POOL_MAX || 10),
  },
  migrations: {
    directory: path.join(__dirname, 'db', 'migrations'),
    tableName: 'knex_migrations',
    extension: 'js',
  },
};

export default {
  ...base,
  development: { ...base },
  test: { ...base },
  production: { ...base },
};