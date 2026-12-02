import { env } from './src/config/env.js';

export default {
  client: 'pg',
  connection: env.DATABASE_URL,
  migrations: {
    directory: './db/migrations',
    extension: 'js',
  },
  pool: { min: 0, max: 10 },
};
