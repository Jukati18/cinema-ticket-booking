import { describe, expect, it } from 'vitest';
import { assertNotCoreDatabase, resolveDatabaseUrl } from '../../src/config/database-url.js';

const paymentUrl = 'postgres://u:p@db:5432/cinema_payment';
const coreUrl = 'postgres://u:p@db:5432/cinema_core';

describe('resolveDatabaseUrl', () => {
  it('prefers PAYMENT_DATABASE_URL over DATABASE_URL', () => {
    expect(resolveDatabaseUrl({ PAYMENT_DATABASE_URL: paymentUrl, DATABASE_URL: coreUrl })).toBe(paymentUrl);
  });

  it('falls back to DATABASE_URL', () => {
    expect(resolveDatabaseUrl({ DATABASE_URL: paymentUrl })).toBe(paymentUrl);
  });

  it('builds a URL from POSTGRES_* and never targets POSTGRES_DB', () => {
    const url = resolveDatabaseUrl({
      POSTGRES_USER: 'user@cinema',
      POSTGRES_PASSWORD: 'p@ss/word',
      POSTGRES_HOST: 'db',
      POSTGRES_PORT: '6543',
      POSTGRES_DB: 'cinema_core',
    });
    expect(url).toBe('postgres://user%40cinema:p%40ss%2Fword@db:6543/cinema_payment');
  });

  it('uses local development defaults for an empty environment', () => {
    expect(resolveDatabaseUrl({})).toBe('postgres://cinema:change-me@localhost:5432/cinema_payment');
  });
});

describe('assertNotCoreDatabase', () => {
  it('allows the payment database', () => {
    expect(() => assertNotCoreDatabase(paymentUrl, {})).not.toThrow();
  });

  it('rejects the default core database', () => {
    expect(() => assertNotCoreDatabase(coreUrl, {})).toThrow('must not use the core database');
  });

  it('rejects a renamed core database taken from POSTGRES_DB', () => {
    expect(() => assertNotCoreDatabase('postgres://u:p@db:5432/my_core', { POSTGRES_DB: 'my_core' })).toThrow('my_core');
  });

  it('accepts a connection object with connectionString (DB_SSL=true)', () => {
    const connection = { connectionString: paymentUrl, ssl: { rejectUnauthorized: false } };
    expect(() => assertNotCoreDatabase(connection, {})).not.toThrow();
  });

  it('rejects the core database inside a connection object', () => {
    const connection = { connectionString: coreUrl, ssl: { rejectUnauthorized: false } };
    expect(() => assertNotCoreDatabase(connection, {})).toThrow('must not use the core database');
  });

  it('checks the database field of a host-based connection object', () => {
    expect(() => assertNotCoreDatabase({ host: 'db', database: 'cinema_payment' }, {})).not.toThrow();
    expect(() => assertNotCoreDatabase({ host: 'db', database: 'cinema_core' }, {})).toThrow('cinema_core');
  });
});