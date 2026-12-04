# services/api (core service)

Movies, cinemas, screens, seats, showtimes, bookings, authentication, reports.

- Port: `3001` · Database: `cinema_core` · Health: `GET /health`
- `src/` layout: `config/` (env), `routes/`, `controllers/`, `services/` (business logic), `repositories/` (Knex), `middlewares/`, `schemas/` (zod), `utils/`.
- `db/migrations`: Knex migrations for PostgreSQL.
- Run: `npm run dev` · Migrate: `npm run db:migrate` · Roll back: `npm run db:rollback`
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

## Authentication tables

- `users`: account identity, bcrypt password hash, role/status and email verification timestamp.
- `refresh_tokens`: SHA-256 token hashes, rotation family and revocation/replacement metadata.

The API never stores a raw refresh token. Logout, email verification delivery, password reset, and admin user management remain outside this scope.
