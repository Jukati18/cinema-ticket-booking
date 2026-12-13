# services/payment

Simulated payment service. Core (`services/api`) calls it server-to-server; it reports results back to Core with HMAC-signed webhooks.

- Port: `3002` · Health: `GET /health` · Internal API prefix: `/api/v1/internal`
- Database: `cinema_payment` (PostgreSQL, Knex). The service refuses to use the core database.
- Layout: `db/migrations/` and `src/` (`config/`, `db/`, `routes/`, `controllers/`, `services/`, `middlewares/`, `repositories/`, `schemas/`, `utils/`).

## Run locally
```bash
cp ../../.env.example ../../.env   # once, from services/payment
npm ci
npm run db:setup                   # waits for PostgreSQL, then applies migrations
npm run dev
```
`npm run db:setup` and `npm run db:migrate` run the same migration script.

With Docker (from the repository root), `docker compose up --build` runs `payment-migrate` before `payment` starts.

The `cinema_payment` database is created by `docker/postgres/init/01-create-databases.sql`, which only runs on an empty volume. If an old volume has no `cinema_payment` database, create it manually, or run `docker compose down -v` (this deletes all local data).

## Endpoints
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | none | Liveness check |
| POST | `/api/v1/internal/payments` | service token (API key outside production) | Create a simulated payment (`202`, status `pending`) |
| POST | `/api/v1/internal/refunds` | service token (API key outside production) | Refund 100% of a succeeded payment (`202`, status `pending`) |

Both POST endpoints require an `Idempotency-Key` (UUID). The same key with the same payload returns the original record; a different payload returns `422 IDEMPOTENCY_KEY_CONFLICT`.

## Database tables
`booking_id` refers to a booking in `cinema_core`, so it has no foreign key here.

### `payments`
| Column | Type | Rules |
|---|---|---|
| `id` | uuid | Primary key |
| `booking_id` | uuid | Not null, indexed (`payments_booking_idx`) |
| `method` | text | `mock_card` or `mock_wallet` |
| `total_amount` | integer | VND, `>= 1` |
| `status` | text | `pending` (default), `succeeded`, `failed`, `expired` |
| `created_at` | timestamptz | Default `now()` |
| `expires_at` | timestamptz | Not null, later than `created_at` |
| `updated_at` | timestamptz | Default `now()` |

Partial unique index `payments_one_pending_per_booking_uq`: one `pending` payment per booking.

### `refunds`
| Column | Type | Rules |
|---|---|---|
| `id` | uuid | Primary key |
| `payment_id` | uuid | Foreign key to `payments.id` (`ON DELETE RESTRICT`), indexed |
| `total_amount` | integer | VND, `>= 1` |
| `reason` | text | `booking_cancelled` or `payment_expired` |
| `status` | text | `pending` (default), `succeeded`, `failed` |
| `created_at` | timestamptz | Default `now()` |
| `updated_at` | timestamptz | Default `now()` |

Partial unique index `refunds_one_active_per_payment_uq`: one `pending` or `succeeded` refund per payment. A failed refund can be retried.

### `payment_idempotency`
| Column | Type | Rules |
|---|---|---|
| `id` | uuid | Primary key |
| `scope` | text | `payment` or `refund` |
| `idempotency_key` | uuid | Unique together with `scope` |
| `fingerprint` | text | Request payload used to detect key reuse |
| `resource_id` | uuid | `payments.id` or `refunds.id`, depending on `scope` |
| `created_at` | timestamptz | Default `now()` |

Concurrent requests with the same key are serialized with `pg_advisory_xact_lock`.

## Simulated lifecycle
1. A payment starts as `pending`.
2. After `PAYMENT_SIMULATION_DELAY_MS` it becomes `succeeded` and Core receives `payment.succeeded`.
3. If `expiresAt` comes first it becomes `expired` and Core receives `payment.expired`.
4. With `X-Demo-Scenario: failed` (only when `PAYMENT_ALLOW_DEMO_SCENARIOS=true`) it becomes `failed` and Core receives `payment.failed`.
5. Refunds follow the same pattern with `refund.succeeded` / `refund.failed`.

Scheduled results are kept in process memory: a payment or refund still `pending` when the service restarts is not settled automatically.

## Server-to-server security
| Mechanism | Details |
|---|---|
| Service token | `Authorization: Bearer <JWT>`, Ed25519 (`EdDSA` only). Checks `iss`, `aud`, `exp`, lifetime ≤ 60 s and scope `payments:write`. Bad token → `401 INVALID_API_KEY`, missing scope → `403 FORBIDDEN`. |
| API key | `X-Api-Key`, compared in constant time. **Development and test only.** |
| Webhook | Headers `X-Webhook-Timestamp` (unix seconds) and `X-Webhook-Signature` = hex `HMAC-SHA256(WEBHOOK_SECRET, "<timestamp>.<raw body>")`. The body contains a unique `eventId`. Core rejects signatures that do not match and timestamps more than 5 minutes off, and answers `200 { duplicate: true }` for an already processed `eventId`. |

Failed webhook deliveries are attempted up to 3 times in total (network error, 5xx, 429) with the same `eventId` and a fresh timestamp.

### Production mode (`NODE_ENV=production`)
- `SERVICE_TOKEN_PUBLIC_KEY` is required here and `SERVICE_TOKEN_PRIVATE_KEY` is required in Core. Both refuse to start without their key.
- Only the Ed25519 service token is accepted; `X-Api-Key` is ignored and such requests get `401`.
- The development `PAYMENT_API_KEY` and `WEBHOOK_SECRET` are refused at startup.
- `PAYMENT_ALLOW_DEMO_SCENARIOS` must be `false`.

The Docker image sets `NODE_ENV=production` by default; `docker-compose.yml` overrides it to `development`.

Generate a key pair from the repository root. Give the private key to Core only and never commit it:
```bash
npm run keys:generate
```

## Logging and tracing
- JSON logs with Pino and `pino-http`; set the level with `LOG_LEVEL` (default `info`).
- `x-api-key`, `authorization`, `webhookSecret`, `apiKey` and `token` are redacted.
- The service reuses the incoming `X-Request-Id` (or generates one), returns it in the response and sends it on the resulting webhook. The header is not part of the HMAC signature.

## Environment variables
| Variable | Default (dev) | Description |
|---|---|---|
| `PAYMENT_DATABASE_URL` | built from `POSTGRES_*`, database `cinema_payment` | Payment database. Takes precedence over `DATABASE_URL`. |
| `DATABASE_URL` | none | Used when `PAYMENT_DATABASE_URL` is empty (Docker Compose). |
| `PORT` | `3002` | HTTP port. |
| `PAYMENT_API_KEY` | dev key | Shared secret for Core calls (≥ 32 chars). |
| `WEBHOOK_SECRET` | dev secret | HMAC key for webhooks (≥ 32 chars). |
| `WEBHOOK_TARGET_URL` | `http://localhost:3001/api/v1/internal/webhooks/payments` | Core webhook endpoint. |
| `SERVICE_TOKEN_PUBLIC_KEY` | empty | Ed25519 public key (PEM, `\n` for newlines). Required in production. |
| `SERVICE_TOKEN_ISSUER` / `SERVICE_TOKEN_AUDIENCE` | `cinema-core` / `payment-service` | Expected token claims. |
| `PAYMENT_SIMULATION_DELAY_MS` | `2000` | Delay before the simulated result. |
| `PAYMENT_ALLOW_DEMO_SCENARIOS` | `false` | Allow `X-Demo-Scenario`. Must be `false` in production. |
| `LOG_LEVEL` | `info` | Pino log level. |

## Test and lint
```bash
npm test       # Vitest + Supertest; no database needed
npm run lint
```
Route tests use `InMemoryPaymentRepository`, and the migration test uses a fake Knex object, so the automated tests do not exercise the real PostgreSQL queries. To check those, run `npm run db:setup` and one checkout through Docker Compose.
