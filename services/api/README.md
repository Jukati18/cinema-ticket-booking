# services/api (core service)

Movies, cinemas, auditoriums, seats, showtimes, bookings, authentication, and reports.

- Port: `3001` · Database: `cinema_core` (PostgreSQL 17) · Health: `GET /health`
- `src/` layout: `config/` (env), `routes/`, `controllers/`, `services/` (business logic), `repositories/` (Knex), `jobs/` (UC22 hold expiry cleanup), `middlewares/`, `schemas/` (zod), `utils/`.
- `db/` layout: `migrations/` (Knex schema), `seeds/` (idempotent demo data), `seed-data/` (deterministic catalog/layout/schedule builders), `migrate-and-seed.js`, `db-check.js`.
- Run: `npm run dev` · Migrate: `npm run db:migrate` · Roll back: `npm run db:rollback` · Seed: `npm run db:seed`
- Test: `npm test` · Coverage: `npm run test:coverage` (target ≥ 60%) · Lint: `npm run lint`

## Endpoints
| Method | Path | Description |
|---|---|---|
| GET | `/health` | Liveness check |
| POST | `/auth/register` | Create an unverified customer account |
| POST | `/auth/login` | Issue a 15-minute access token and refresh cookie |
| POST | `/auth/refresh` | Atomically rotate the refresh token |
| GET | `/me` | Return the authenticated user's filtered profile |
| PATCH | `/me` | Update only `fullName` and/or `phone` |
| GET | `/api/v1/cinemas` | Paginated list of active cinemas (`page`, `pageSize`) |
| GET | `/api/v1/cinemas/:cinemaId` | Public details of an active cinema |
| POST | `/api/v1/cinemas` | Create a cinema (`admin`) |
| PATCH | `/api/v1/cinemas/:cinemaId` | Update a cinema (`admin`) |
| DELETE | `/api/v1/cinemas/:cinemaId` | Delete a cinema without attached screens (`admin`) |
| GET | `/api/v1/screens` | Paginated list of active screens (`cinemaId`, `page`, `pageSize`) |
| GET | `/api/v1/screens/:screenId` | Screen details and physical seat layout |
| POST | `/api/v1/screens` | Create a screen and optional initial seat layout (`admin`, `manager`) |
| PATCH | `/api/v1/screens/:screenId` | Update a screen (`admin`, cinema-scoped `manager`) |
| DELETE | `/api/v1/screens/:screenId` | Delete a screen without existing showtimes (`admin`, cinema-scoped `manager`) |
| GET | `/api/v1/movies` | Search & list active movies (`q`, `releaseStatus`, `sort`, `page`, `pageSize`) |
| GET | `/api/v1/movies/:movieId` | Public details of an active movie |
| POST | `/api/v1/movies` | Create a movie (`admin`) |
| PATCH | `/api/v1/movies/:movieId` | Update a movie (`admin`) |
| DELETE | `/api/v1/movies/:movieId` | Delete a movie without existing showtimes (`admin`) |
| GET | `/api/v1/showtimes` | Filter, allow-list sort & paginate showtimes (`movieId`, `cinemaId`, `date`, `format`, `timeSlot`, `status`, `sort`, `page`, `pageSize`) |
| GET | `/api/v1/showtimes/:showtimeId` | Showtime details, seat counts & active ticket price table |
| POST | `/api/v1/showtimes` | Schedule a showtime & generate `showtime_seats` (`admin`, cinema-scoped `manager`) |
| PATCH | `/api/v1/showtimes/:showtimeId` | Update showtime schedule or transition status (`admin`, cinema-scoped `manager`) |
| DELETE | `/api/v1/showtimes/:showtimeId` | Delete a showtime without holds or bookings (`admin`, cinema-scoped `manager`) |
| GET | `/api/v1/showtimes/:showtimeId/seats` | Live auditorium seat map (`available`/`held`/`booked`, `heldByMe`, lazy expiry) |
| POST | `/api/v1/showtimes/:showtimeId/holds` | Hold seats atomically (all-or-nothing, `HOLD_TTL_SECONDS=420`, SHA-256 hashed `bookingToken`) |
| GET | `/api/v1/holds/:holdId` | Retrieve active seat hold (`X-Booking-Token` or `Authorization`) |
| PUT | `/api/v1/holds/:holdId` | Atomically replace held seats preserving `expiresAt` (`X-Booking-Token` or `Authorization`) |
| DELETE | `/api/v1/holds/:holdId` | Voluntarily release an active seat hold (`X-Booking-Token` or `Authorization`) |
| GET | `/api/v1/combos` | Paginated list of active popcorn & drink combos (`page`, `pageSize`) |
| GET | `/api/v1/combos/:comboId` | Public details of an active combo |
| POST | `/api/v1/combos` | Create a snack combo (`admin`) |
| PATCH | `/api/v1/combos/:comboId` | Update a snack combo (`admin`) |
| DELETE | `/api/v1/combos/:comboId` | Delete an unused snack combo (`admin`) |
| GET | `/api/v1/ticket-prices` | List chain-wide ticket price rules (`format`, `seatType`, `includeInactive`, `page`, `pageSize`) |
| PUT | `/api/v1/ticket-prices` | Bulk upsert ticket price rules by `format` + `seatType` (`admin`) |
| PATCH | `/api/v1/ticket-prices/:priceId` | Update a ticket price rule (`admin`) |
| POST | `/api/v1/bookings` | Create a `pending_payment` booking from an active hold (Guest `X-Booking-Token` or Customer `Bearer`, `Idempotency-Key`) |
| GET | `/api/v1/bookings/:bookingId` | Poll booking status and retrieve e-tickets (`Cache-Control: no-store`) |
| POST | `/api/v1/bookings/:bookingId/payments` | Initiate simulated payment via Payment Service (`Idempotency-Key`) |
| POST | `/api/v1/bookings/lookup` | Public guest booking lookup by `bookingCode` + `email` with masked PII (`Cache-Control: no-store`) |
| POST | `/api/v1/bookings/cancellation` | Cancel a confirmed guest booking ≥ 120 min before showtime (`Idempotency-Key`) |
| POST | `/api/v1/bookings/:bookingId/cancellation` | Cancel a confirmed customer booking (`Bearer`, `Idempotency-Key`) |
| POST | `/api/v1/internal/webhooks/payments` | Receive HMAC-SHA256 signed payment/refund webhook from Payment Service |

`/me` requires an access token in `Authorization: Bearer <token>`. Every authenticated request reloads the account from PostgreSQL, so role, cinema assignment, and account status changes apply immediately. Responses never expose password hashes or refresh tokens.

## Authorization and IDOR protection

- `authorize(...roles)` enforces role-based access and returns `403 FORBIDDEN` when the current role is not allowed.
- `scopeToCinema(resolveCinemaId)` lets admins access all cinemas, restricts managers/staff to their assigned cinema, and returns the same `404 NOT_FOUND` for missing or cross-cinema resources.
- `requireOwnership(resolveOwnerId)` returns the same `404 NOT_FOUND` for a missing resource or a resource owned by another user.

These reusable helpers are covered independently and are ready to be mounted on Core routes when those feature routes are available.

## Basic security

- Helmet security headers and configured CORS origins are enabled globally.
- Global rate limit defaults to 100 requests per 15 minutes and excludes `/health`.
- Register/login share a stricter default of 10 attempts per 15 minutes.
- A forgot-password limiter (5 attempts per 15 minutes) is exported but intentionally not mounted until that endpoint exists.
- Responses with status `5xx` do not consume a rate-limit quota.

Rate limits can be configured with `GLOBAL_RATE_LIMIT_*`, `AUTH_RATE_LIMIT_*`, and `FORGOT_PASSWORD_RATE_LIMIT_*` variables from the root `.env.example`.

## Database Setup

### Automatic via Docker Compose (recommended)
From the repository root:
```bash
cp .env.example .env
docker compose up -d --build --wait
```
Startup order: `postgres` (healthy) → `api-migrate` (`knex migrate:latest` + `knex seed:run`, exits 0) → `api`.
All seeds are idempotent, so re-running `docker compose up` does not duplicate rows.

To inspect migration/seed logs or reset the database completely:
```bash
docker compose logs api-migrate
docker compose down -v
```

### Manual Knex Commands
From `services/api/` (uses `DATABASE_URL` or root `.env` `POSTGRES_*` variables):

| Command | Description |
|---|---|
| `npm run db:setup` | Wait for PostgreSQL, run latest migrations, then run all seeds |
| `npm run db:migrate` | Run pending Knex migrations |
| `npm run db:rollback` | Roll back the latest migration batch |
| `npm run db:rollback:all` | Roll back all migrations |
| `npm run db:seed` | Run all seed files (idempotent) |
| `npm run db:check` | Verify seed counts, seat types, on-sale showtimes, and re-seed idempotency |

Environment variables:
- `DATABASE_URL`: PostgreSQL connection string (default constructed from `POSTGRES_*` in `.env`).
- `SEED_DEMO`: `true` (default) seeds demo users and sample bookings; set `false` for catalog + showtimes only.
- `SEED_DAYS_AHEAD`: number of days of showtimes generated ahead of today (default `7`, plus yesterday for history).

## Tables (`cinema_core`)

20 core tables following `openapi-guest-booking-v1.yaml`, `docs/api/booking-state-machine.md`, and the project ERD:

| Domain | Tables |
|---|---|
| Cinema & Seats | `cinemas`, `auditoriums`, `seats` |
| Catalog & Pricing | `genres`, `movies`, `movie_genres`, `ticket_prices`, `combos` |
| Showtimes | `showtimes`, `showtime_seats` |
| Authentication | `users`, `refresh_tokens`, `account_tokens` |
| Booking & Tickets | `seat_holds`, `bookings`, `booking_seats`, `booking_combos`, `tickets` |
| Idempotency & Webhooks | `payment_events`, `idempotency_keys` |

> **Database boundary:** `payments` and `refunds` belong to `cinema_payment` (`services/payment`), and `email_deliveries` belongs to `services/notification`. `bookings.payment_id`, `payment_events.payment_id`, and `payment_events.refund_id` are logical UUID references.

```mermaid
erDiagram
  cinemas ||--o{ auditoriums : has
  auditoriums ||--o{ seats : contains
  movies ||--o{ movie_genres : tagged
  genres ||--o{ movie_genres : tags
  movies ||--o{ showtimes : screened_in
  auditoriums ||--o{ showtimes : hosts
  showtimes ||--o{ showtime_seats : has
  seats ||--o{ showtime_seats : maps_to
  showtimes ||--o{ seat_holds : reserves
  users ||--o{ seat_holds : owns
  users ||--o{ refresh_tokens : has
  users ||--o{ account_tokens : has
  cinemas ||--o{ users : employs
  seat_holds ||--o| bookings : converts_to
  showtimes ||--o{ bookings : for
  users ||--o{ bookings : places
  bookings ||--o{ booking_seats : includes
  showtime_seats ||--o{ booking_seats : allocated_to
  bookings ||--o{ booking_combos : includes
  combos ||--o{ booking_combos : ordered_as
  booking_seats ||--o| tickets : issues
  bookings ||--o{ payment_events : logs
```

### Key Database Constraints
- **No overlapping showtimes in an auditorium:** `EXCLUDE USING gist (auditorium_id WITH =, tstzrange(starts_at, ends_at) WITH &&)` via `btree_gist`.
- **Seat capacity & maintenance:** `seats.capacity = 2` for `couple` and `1` for `standard`/`vip`; `seats.is_active` flags out-of-service seats.
- **Seat state invariant (`showtime_seats`):** `available` ⇒ both `current_hold_id` and `current_booking_id` are `NULL`; `held` ⇒ only `current_hold_id` is set; `booked` ⇒ only `current_booking_id` is set.
- **Single active hold per token:** partial unique index on `seat_holds(hold_token_hash) WHERE status = 'active'`.
- **Money & codes:** integer VND (`total_amount = seats_amount + combos_amount`, `refunded_amount <= total_amount`); `booking_code` matches `^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$`.
- **Replay & idempotency protection:** `payment_events.event_id` PK; `idempotency_keys(owner, endpoint, key)` unique.

## Seed & Demo Data

Seeded automatically (`01_reference.js`, `02_showtimes.js`, `03_demo_users_and_bookings.js`):
- **4 cinemas** (Quận 1, Quận 7, Thủ Đức, Gò Vấp), **8 auditoriums**, **217 physical seats** (`104 standard`, `86 vip`, `27 couple`, including 1 inactive seat `A08` in Cinema Quận 1 – Phòng 02).
- **9 genres**, **10 movies** (9 `active` using real posters under `apps/web/public/movies/`, 1 `inactive` with `poster_url = null`), **9 chain-wide ticket prices** (`2D`/`3D`/`IMAX` × `standard`/`vip`/`couple`), **4 combos** (1 discontinued).
- **320 showtimes** across yesterday through +7 days (`Asia/Ho_Chi_Minh`), 5 daily slots covering `morning`, `afternoon`, `evening`, and `night`, plus `8,680` `showtime_seats`.

### Demo Accounts (password: `Cinema@123`)
| Email | Role | Status | Cinema |
|---|---|---|---|
| `an@example.test` | `customer` | `active` (verified) | – |
| `binh@example.test` | `customer` | `active` (unverified) | – |
| `mai@example.test` | `customer` | `active` | – |
| `locked@example.test` | `customer` | `locked` | – |
| `staff@example.test` | `staff` | `active` | Cinema Quận 1 |
| `manager@example.test` | `manager` | `active` | Cinema Quận 1 |
| `admin@example.test` | `admin` | `active` | – |

### Demo Booking Codes
| `bookingCode` | Contact Email | Status | Notes |
|---|---|---|---|
| `CB7K3M9P` | `guest@example.test` | `confirmed` | Guest booking on upcoming showtime (ready for lookup & cancellation) |
| `CB3P5S9V` | `mai@example.test` | `confirmed` | Couple seat (1 QR ticket for 2 guests) |
| `CB2N4R8T` | `an@example.test` | `confirmed` | Completed showtime, tickets `used` |
| `CB4Q6T2W` | `an@example.test` | `cancelled` | `refund_status = succeeded` |
| `CB5R7U3X` | `mai@example.test` | `pending_payment` | Active hold |
| `CB6S8V4Y` | `expired@example.test` | `expired` | No tickets issued |

### Fixed Reference IDs (matching OpenAPI v1.0 examples)
- Movies: `11111111-1111-4111-8111-111111111101` .. `...1110`
- Genres: `22222222-2222-4222-8222-222222222201` .. `...2209`
- Cinemas: `33333333-3333-4333-8333-333333333301` .. `...3304`
- Auditoriums: `44444444-4444-4444-8444-444444444401` .. `...4408`
- Seats (Cinema Quận 1 – Phòng 01): `e1a00000-0000-4000-8000-000000000001` (`A01`) .. `...0010` (`C02`)
- Combos: `55555555-5555-4555-8555-555555555501` .. `...5504`
