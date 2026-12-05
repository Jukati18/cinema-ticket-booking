import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../.env');

if (!process.env.DATABASE_URL && fs.existsSync(rootEnvPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnvPath);
}

const connection = process.env.DATABASE_URL || {
  host: process.env.POSTGRES_HOST || 'localhost',
  port: Number(process.env.POSTGRES_PORT || 5432),
  user: process.env.POSTGRES_USER || 'cinema',
  password: process.env.POSTGRES_PASSWORD || 'change-me',
  database: process.env.POSTGRES_DB || 'cinema_core',
};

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
  seeds: {
    directory: path.join(__dirname, 'db', 'seeds'),
  },
};

export default {
  ...base,
  development: { ...base },
  test: { ...base },
  production: { ...base },
};
