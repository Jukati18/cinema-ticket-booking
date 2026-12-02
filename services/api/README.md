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

## Authentication tables

- `users`: account identity, bcrypt password hash, role/status and email verification timestamp.
- `refresh_tokens`: SHA-256 token hashes, rotation family and revocation/replacement metadata.

The API never stores a raw refresh token. SCRUM-21 intentionally does not include logout, `/auth/me`, email verification delivery or password reset.
