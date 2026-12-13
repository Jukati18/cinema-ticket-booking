// Single place that decides which database the payment service connects to.
// Kept free of other imports so that knexfile.js, env.js and the migration runner can all use it.

// PAYMENT_DATABASE_URL wins because the root .env shares DATABASE_URL with the core API (cinema_core).
export function resolveDatabaseUrl(source = process.env) {
  if (source.PAYMENT_DATABASE_URL) return source.PAYMENT_DATABASE_URL;
  if (source.DATABASE_URL) return source.DATABASE_URL;

  const user = encodeURIComponent(source.POSTGRES_USER || 'cinema');
  const password = encodeURIComponent(source.POSTGRES_PASSWORD || 'change-me');
  const host = source.POSTGRES_HOST || 'localhost';
  const port = source.POSTGRES_PORT || '5432';
  // POSTGRES_DB names the core database, so it is deliberately not used here.
  return `postgres://${user}:${password}@${host}:${port}/cinema_payment`;
}

// Each service owns its own database: refuse to create or use payment tables inside the core one.
export function assertNotCoreDatabase(url, source = process.env) {
  const database = decodeURIComponent(new URL(url).pathname.slice(1));
  const coreDatabase = source.POSTGRES_DB || 'cinema_core';
  if (database === coreDatabase) {
    throw new Error(
      `The payment service must not use the core database "${coreDatabase}". Set PAYMENT_DATABASE_URL to the cinema_payment database.`,
    );
  }
}
