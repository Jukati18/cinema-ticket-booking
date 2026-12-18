import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../../.env');

if (!process.env.DATABASE_URL && fs.existsSync(rootEnvPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnvPath);
}

// DB_SSL=true enables TLS for managed PostgreSQL (Render, DigitalOcean).
const ssl = process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined;

function resolveConnection() {
  if (process.env.DATABASE_URL) {
    return ssl ? { connectionString: process.env.DATABASE_URL, ssl } : process.env.DATABASE_URL;
  }
  return {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: Number(process.env.POSTGRES_PORT || 5432),
    user: process.env.POSTGRES_USER || 'cinema',
    password: process.env.POSTGRES_PASSWORD || 'change-me',
    database: process.env.POSTGRES_DB || 'cinema_core',
    ...(ssl ? { ssl } : {}),
  };
}

const connection = resolveConnection();

const parsedTimeout = Number(process.env.DB_STATEMENT_TIMEOUT_MS ?? 5000);
const statementTimeoutMs = Number.isInteger(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 5000;

const base = {
  client: 'pg',
  connection,
  pool: {
    min: 0,
    max: Number(process.env.DB_POOL_MAX || 10),
    afterCreate(conn, done) {
      conn.query(`SET statement_timeout = ${statementTimeoutMs}`, (err) => done(err, conn));
    },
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