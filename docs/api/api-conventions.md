# Backend – Frontend API Conventions

> Status: **v1.0 (frozen for Guest Booking Flow)**. Synchronized with [openapi-guest-booking-v1.yaml](docs/api/openapi-guest-booking-v1.yaml) and [booking-state-machine.md](docs/api/booking-state-machine.md).
> Author: Viet (M1). Inputs: `web-project-short.md` sections 2 and 3, ERD v3 (`Authentication_Du_lieu_mau_v3.xlsx`), Use Cases (UC01–UC08, UC22, UC23).
> The OpenAPI specification (generated from zod schemas) must match this document. If the two disagree, fix both so they match before merging.

---

## 1. General conventions

| Topic | Convention |
|---|---|
| Base URL | `{VITE_API_URL}/api/v1` (for example `http://localhost:3001/api/v1`; Payment Service internal API uses `http://localhost:3002/api/v1`). `GET /health` is the exception: no prefix, not versioned. |
| Format | JSON, UTF-8, header `Content-Type: application/json`. |
| JSON field names | English `camelCase` (`showtimeId`, `totalAmount`, `auditoriumName`). Database columns use `snake_case`; the repository/DTO layer converts between them. |
| Endpoint names | Plural nouns, lowercase, `kebab-case` (`/showtimes`, `/combos`). Actions that are not plain CRUD are modeled as sub-resources (`POST /bookings/{id}/payments`, `POST /bookings/lookup`, `POST /bookings/cancellation`). |
| Enum values | Lowercase `snake_case` (`on_sale`, `pending_payment`, `standard`). Exception: movie formats `2D`, `3D`, `IMAX`. |
| IDs | UUID v4 strings. The FE must not assume any ordering or meaning of an ID. |
| Date-time | ISO 8601, **UTC, with `Z` suffix**, e.g. `2026-11-30T07:00:00.000Z`. The FE converts to `Asia/Ho_Chi_Minh` for display (`Intl`); the BE never sends pre-formatted strings. |
| Date (no time) | `YYYY-MM-DD`, interpreted as a calendar day in `Asia/Ho_Chi_Minh` (used by the showtime date filter). |
| Money | **Integer VND**, no decimals, field names end with `Amount` (`priceAmount: 95000`, `totalAmount: 245000`). The FE formats it as `95.000 ₫`. Never strings, never floats. |
| Empty values | A field with no value is `null` (never omitted, never an empty string). Empty collections are `[]`. |
| Request ID | Every response has an `X-Request-Id` header; error bodies also contain it. The FE records it when reporting an error so the team can trace logs. |

### Headers

| Header | Direction | Description |
|---|---|---|
| `Authorization: Bearer <accessToken>` | FE → BE | Required for endpoints that need login. The access token lives 15 minutes and the FE keeps it **in memory only**. |
| `X-Booking-Token` | FE → BE | For **guests**: the opaque token returned by `POST /showtimes/{id}/holds`, proving ownership of the hold and of the booking created from it (section 7). Logged-in customers use `Authorization` instead. |
| `Idempotency-Key: <uuid>` | FE → BE / S2S | Required for **`POST /bookings`**, **`POST /bookings/{id}/payments`**, **`POST /bookings/cancellation`**, and internal payment/refund calls. Scoped to `(owner, endpoint, key)` and retained for **24 hours**. Re-sending the same key with the same payload returns the previous result; reusing the key with a different payload returns `422 IDEMPOTENCY_KEY_CONFLICT`. |
| `X-Request-Id` | BE → FE | Request identifier, propagated across services. |
| `Retry-After` | BE → FE | Sent with `429`, in seconds. |
| `Cache-Control: no-store` | BE → FE | Sent on `GET /bookings/{id}`, `POST /bookings/lookup`, and `POST /bookings/cancellation` to prevent caching personal or booking data. |
| `Authorization: Bearer <service token>` | Core → Payment | **Preferred** server-to-server credential: an Ed25519 (`EdDSA`) JWT with `iss`, `aud=payment-service`, `sub=core-api`, `jti`, `scope=payments:write` and a lifetime of at most 60 seconds. Core signs it with a private key; the Payment Service only holds the public key. |
| `X-Api-Key` | Core → Payment | Fallback for local development when no service token key is configured (verified with timing-safe equality). |
| `X-Webhook-Timestamp` / `X-Webhook-Signature` | Payment → Core | Unix epoch seconds (max 5-minute skew) and hex `HMAC-SHA256(WEBHOOK_SECRET, "<timestamp>.<rawBody>")` on `POST /internal/webhooks/payments`. Core verifies both **before** validating the JSON body, so a forged request always gets `401`, never `400`. |

### Refresh token

The refresh token is **not** in the body or in a header. The server sets a `cinema_refresh` cookie (`HttpOnly`, `SameSite=Strict`, `Path=/auth`, seven-day lifetime). `Secure` is required in production and disabled only for local HTTP development. The FE calls `POST /auth/refresh` with `credentials: 'include'` and cannot read this cookie. Logout is outside SCRUM-21.

---

## 2. Success responses

Every successful response wraps its payload in a `data` key.

**Single object** – `200 OK` (or `201 Created` when creating):

```json
{ "data": { "id": "…", "…": "…" } }
```

**Paginated list** – `200 OK`:

```json
{
  "data": [ { "id": "…" }, { "id": "…" } ],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 134, "totalPages": 7 }
}
```

**No content** (delete hold, logout) – `204 No Content`, no body.

| Action | HTTP status |
|---|---|
| Successful read / update / cancel | `200` |
| Created (with a `Location` header pointing to the new resource) | `201` |
| Accepted and processed asynchronously (payment, refund) | `202` |
| Deleted / nothing to return | `204` |

---

## 3. Error responses

Every error (4xx, 5xx, including 404 for an unknown route) uses exactly one shape, matching the handlers already in `app.js` of the three services:

```json
{
  "error": {
    "code": "SEAT_ALREADY_HELD",
    "message": "One or more seats are already held by another session",
    "details": [ { "field": "seatIds[1]", "code": "seat_held", "message": "Seat A04 is held" } ],
    "requestId": "b6f1c7e2-3f4a-4c0e-9a55-1f2d5d0c9a11"
  }
}
```

| Field | Convention |
|---|---|
| `code` | **Uppercase `SNAKE_CASE`, English** error code. The FE branches on `code` only and uses it to pick the Vietnamese message. |
| `message` | English sentence for developers (logs, debugging). **The FE never renders `message` directly to users**; it keeps a `code` → Vietnamese text map. |
| `details` | Optional array, mainly for validation errors, per-seat conflicts, and price-change details. Each item is `{ field, code, message }`. `field` is a path into the request body (`contact.email`, `seatIds[1]`). |
| `requestId` | Same value as the `X-Request-Id` header. |

The server **never** returns stack traces, SQL statements or database error messages (a `500` is always the generic `INTERNAL_ERROR`).

### Generic & security error codes

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Body, query or params violate the zod schema (with `details`). |
| 400 | `INVALID_QUERY` | A `sort` or filter parameter is not in the allowed list. |
| 401 | `UNAUTHENTICATED` | Missing or malformed `Authorization` / `X-Booking-Token`. |
| 401 | `TOKEN_EXPIRED` | Access token expired. The FE calls `/auth/refresh` and retries **exactly once**. |
| 401 | `TOKEN_INVALID` | Bad signature, `iss`, `aud` or algorithm. The FE signs the user out. |
| 401 | `REFRESH_TOKEN_REUSED` | Reuse of an old refresh token detected; the whole token family is revoked. The FE signs the user out. |
| 401 | `INVALID_CREDENTIALS` | Login email or password is incorrect. The response does not reveal which value failed. |
| 403 | `FORBIDDEN` | Logged in but not allowed (customer calling an admin API, manager of cinema A editing cinema B). |
| 403 | `EMAIL_NOT_VERIFIED` | Login is blocked until the account email is verified. |
| 403 | `ACCOUNT_INACTIVE` | The account is locked or disabled. |
| 403 | `INVALID_ORIGIN` | A browser refresh request came from an origin outside the allow-list. |
| 404 | `NOT_FOUND` | Resource does not exist, **or belongs to someone else** (IDOR protection; the two cases are indistinguishable). |
| 401 | `INVALID_API_KEY` | Missing or wrong `X-Api-Key`, or an invalid service token (bad signature, `iss`, `aud` or expiry), on an internal service endpoint. A valid token without the required scope returns `403 FORBIDDEN`. |
| 401 | `WEBHOOK_SIGNATURE_INVALID` | HMAC-SHA256 verification failed on `POST /internal/webhooks/payments`. |
| 401 | `WEBHOOK_TIMESTAMP_EXPIRED` | `X-Webhook-Timestamp` deviates by more than 5 minutes. |
| 403 | `FORBIDDEN` | Logged in but not allowed (customer calling an admin API, manager of cinema A editing cinema B). |
| 404 | `NOT_FOUND` | Resource does not exist, is ineligible for public lookup, **or belongs to someone else** (IDOR protection; all cases are indistinguishable). |
| 409 | `EMAIL_ALREADY_EXISTS` | Registering with an email that is already used. |
| 413 | `PAYLOAD_TOO_LARGE` | Body exceeds the size limit. |
| 429 | `RATE_LIMITED` | Rate limit exceeded (with `Retry-After`). 5xx system errors never count toward the limit. |
| 500 | `INTERNAL_ERROR` | Unexpected error. |
| 502 / 504 | `UPSTREAM_UNAVAILABLE` / `UPSTREAM_TIMEOUT` | The payment or notification service did not respond. |

### Business error codes (booking & payment)

Rule for choosing the HTTP status: **409** when the current state of a resource conflicts with the request (seat already held, hold expired, price changed); **422** when the request is syntactically valid but violates a business rule.

| HTTP | `code` | Meaning | FE handling |
|---|---|---|---|
| 409 | `SEAT_ALREADY_HELD` | At least one seat is held by another session. `details` lists the conflicting seats. | Reload the seat map, tell the user which seats were lost, let them choose again. |
| 409 | `SEAT_ALREADY_BOOKED` | Seat already sold. | Same as above. |
| 409 | `HOLD_EXPIRED` | The seat hold has expired, been released, or no longer exists. | Clear `sessionStorage`, go back to seat selection, reset booking state. |
| 409 | `HOLD_ALREADY_USED` | Hold was already bound to a booking (different `Idempotency-Key`, or attempting `PUT/DELETE /holds/{id}` after booking creation). | Navigate to the existing booking or prompt user to review. |
| 409 | `BOOKING_ALREADY_PAID` | Booking is already `confirmed` and a payment was submitted again. | Navigate to the ticket page. |
| 409 | `PAYMENT_IN_PROGRESS` | A payment transaction for this booking is still `pending`. | Wait for polling result; do not initiate a second payment. |
| 409 | `PRICE_CHANGED` | Authoritative total at `POST /bookings` differs from `expectedTotalAmount`; `details` carries updated totals. | Display refreshed prices and ask the user to confirm before resubmitting. |
| 409 | `REFUND_ALREADY_COMPLETED` | Payment has already been refunded 100% (internal refund API). | Treat as already refunded. |
| 422 | `SHOWTIME_NOT_ON_SALE` | Showtime status is not `on_sale` or `now >= startTime`. | Hide/disable booking, show error, offer return to showtime list. |
| 422 | `SEAT_NOT_SELECTABLE` | Seat does not belong to the showtime's auditorium. | Reload the seat map. |
| 422 | `ORPHAN_SEAT_NOT_ALLOWED` | Selection leaves exactly one isolated `available` seat between two selected/held/booked seats in the same row with no aisle in between (row edges and aisles do not count; mixing seat types is allowed). | Show an error, let the user reselect. |
| 422 | `SEAT_LIMIT_EXCEEDED` | Total seating `capacity` exceeds **8** per hold (`standard`/`vip` = 1, `couple` = 2). | Show an error. |
| 422 | `COMBO_NOT_AVAILABLE` | Combo does not exist or `is_active = false`. | Refresh combo catalog and prompt user. |
| 422 | `COMBO_QUANTITY_EXCEEDED` | Quantity of a single combo exceeds **10**. | Show an error. |
| 422 | `IDEMPOTENCY_KEY_CONFLICT` | Same `Idempotency-Key` reused with a different request payload. | Generate a new UUID key before retrying. |
| 422 | `CANCELLATION_NOT_ALLOWED` | Booking is not `confirmed`, showtime is not `on_sale`, a ticket is already `used`, or `< 120 minutes` remain before `startTime`. | Show the reason, hide the cancel button. |
| 422 | `TICKET_ALREADY_USED` | Ticket already checked in or cancelled (check-in UI). | Show a red warning to the staff member. |

> This list will grow as modules introduce new errors. Process: add the code to this table and to `ErrorCode` in OpenAPI in the same Pull Request that introduces it, and keep the zod enum in sync.

### Authentication foundation (SCRUM-21)

| Method + path | Success | Notes |
|---|---|---|
| `POST /auth/register` | `202`, `data.status = VERIFICATION_PENDING` | Accepts only `fullName`, `email`, `password`; role cannot be assigned by the client. |
| `POST /auth/verify-email` | `204` | Accepts `{ token }` from the verification email. The link expires after 30 minutes. Invalid, expired, or already-used links return `400 INVALID_VERIFICATION_TOKEN`. |
| `POST /auth/login` | `200`, access token + public user | Requires an active, email-verified account; sets `cinema_refresh`. |
| `POST /auth/refresh` | `200`, rotated access token + public user | Reads and atomically rotates `cinema_refresh`; reuse revokes the whole family. |
| `POST /auth/logout` | `204` | Revokes the refresh session, clears `cinema_refresh`, and succeeds when there is no cookie. The browser sends credentials. |

Access JWTs use HS256, contain `iss`, `aud`, `sub`, `iat` and `exp`, and expire after 15 minutes. The frontend discards its access token on logout. SCRUM-21 did not include `/auth/me`, email verification or password reset endpoints.

---

## 4. Pagination, filtering, sorting

### Pagination

| Parameter | Default | Limits |
|---|---|---|
| `page` | `1` | ≥ 1 |
| `pageSize` | `20` | 1–100. Above 100 returns `400 VALIDATION_ERROR` (not silently capped). |

A list always returns `meta` as in section 2. Every list endpoint is paginated, even small lists.

### Sorting

`sort=<field>` ascending, `sort=-<field>` descending; multiple fields separated by commas: `sort=-startTime,priceFromAmount`. Each endpoint publishes its own **allow-list of sortable fields**; an unknown field returns `400 INVALID_QUERY`. The server never concatenates the `sort` value into SQL.

### Search and filtering

- Autocomplete search: `GET /movies?q=<string>&pageSize=10` (`q` minimum 2 characters). The FE debounces by 300 ms and ignores stale responses.
- Filters use one dedicated parameter per field; multiple values are comma-separated: `format=2D,IMAX`.
- Invalid query parameters return `400`; the FE drops invalid URL query parameters before calling the API (UC01 Flow 3.4).
- No free-form filter syntax (`filter[...]`, expressions).

Filters of the showtime list `GET /showtimes`:

| Parameter | Type | Example |
|---|---|---|
| `movieId` | UUID | `movieId=…` |
| `cinemaId` | UUID | `cinemaId=…` |
| `date` | `YYYY-MM-DD` | `date=2026-11-30` |
| `format` | `2D` \| `3D` \| `IMAX` (comma-separated) | `format=2D,IMAX` |
| `timeSlot` | `morning` (< 12:00) \| `afternoon` (12:00–16:59) \| `evening` (17:00–21:59) \| `night` (≥ 22:00), in `Asia/Ho_Chi_Minh` time | `timeSlot=evening` |
| `status` | `scheduled` \| `on_sale` \| `closed` \| `started` \| `completed` (public callers default to `on_sale`) | `status=on_sale` |

Allowed sort fields on `GET /showtimes`: **`startTime`**, **`priceFromAmount`**. *(Note: `language` is not in v1.)*

---

## 5. Endpoints in the guest booking flow

The full OpenAPI 3.1 contract lives in [docs/api/openapi-guest-booking-v1.yaml](docs/api/openapi-guest-booking-v1.yaml).

### Public API (FE ↔ Core Service)

| Step | Method + path | Auth / Special headers |
|---|---|---|
| Health check | `GET /health` *(no `/api/v1` prefix)* | None |
| Search movies / details | `GET /movies?q=…`, `GET /movies/{movieId}` | None |
| List cinemas | `GET /cinemas` | None |
| List & detail showtimes | `GET /showtimes?…`, `GET /showtimes/{showtimeId}` | None |
| View seat map | `GET /showtimes/{showtimeId}/seats` | Optional `X-Booking-Token` / `Authorization` (for `heldByMe`) |
| Hold seats | `POST /showtimes/{showtimeId}/holds` | Optional `X-Booking-Token` / `Authorization` (atomic release if switching showtime) |
| Read / change / release hold | `GET /holds/{holdId}`, `PUT /holds/{holdId}`, `DELETE /holds/{holdId}` | `X-Booking-Token` or `Authorization` |
| List snack combos (chain-wide) | `GET /combos` | None |
| Create booking | `POST /bookings` | `X-Booking-Token` or `Authorization` + `Idempotency-Key` |
| Initiate payment | `POST /bookings/{bookingId}/payments` | same + `Idempotency-Key` |
| Poll booking / view e-tickets | `GET /bookings/{bookingId}` | `X-Booking-Token` or `Authorization` |
| Look up by code + email (guest) | `POST /bookings/lookup` | None (rate-limited, `Cache-Control: no-store`) |
| Cancel booking (guest) | `POST /bookings/cancellation` | `Idempotency-Key` (body `{ bookingCode, email }`) |
| Cancel booking (customer) | `POST /bookings/{bookingId}/cancellation` | `Authorization` + `Idempotency-Key` |

### Internal API (Server-to-Server – Payment & Webhook)

| Direction | Method + path | Security |
|---|---|---|
| Core → Payment | `POST /internal/payments` | Ed25519 service token (`payments:write`) or `X-Api-Key` (local dev) + `Idempotency-Key` |
| Core → Payment | `POST /internal/refunds` | Ed25519 service token (`payments:write`) or `X-Api-Key` (local dev) + `Idempotency-Key` |
| Payment → Core | `POST /internal/webhooks/payments` | `X-Webhook-Timestamp` (≤ 5 min) + `X-Webhook-Signature` (HMAC-SHA256) |

**Webhook processing order in Core:**
1. Verify `X-Webhook-Signature` against the raw request bytes (timing-safe), then check `X-Webhook-Timestamp` (max 5-minute skew). Failure returns `401`.
2. Validate the JSON body. Failure returns `400 VALIDATION_ERROR`.
3. In one transaction: lock the booking and hold (`FOR UPDATE`), then check `payment_events.event_id`. A known `eventId` returns `200 { duplicate: true }`. Locking first serializes concurrent retries of the same event.
4. Apply the booking state transition and commit.

**Rate limits (env-configurable):**
- Seat holds (`POST /showtimes/{id}/holds`, `PUT /holds/{id}`): **10 req / 1 min** per (IP + owner).
- Guest lookup (`POST /bookings/lookup`): **5 req / 15 min** per IP.

---

## 6. Worked example: a guest books 2 VIP tickets + 1 combo

Scenario: a guest without an account books 2 VIP seats **B01, B02** (`95.000 ₫` each) for a 2D showtime on 30/11/2026 (`14:00` VN time = `07:00Z`), plus 1 *Combo đơn* (`55.000 ₫`). All IDs and tokens below are illustrative.

### Step 1 – Search showtimes & view showtime detail

```http
GET /api/v1/showtimes?movieId=1111…&cinemaId=3333…&date=2026-11-30&format=2D&sort=startTime
```

The BE returns `200`:

```json
{
  "data": [
    {
      "id": "5b1d2c9e-6a41-4f0e-8d3a-0c7f1e2a9b04",
      "movie": { "id": "1111…", "title": "Bí mật thành phố", "posterUrl": "/posters/m02.jpg", "durationMinutes": 110, "ageClassification": "T16" },
      "cinema": { "id": "3333…", "name": "Cinema Quận 1" },
      "auditorium": { "id": "4444…", "name": "Phòng 01" },
      "format": "2D",
      "startTime": "2026-11-30T07:00:00.000Z",
      "endTime": "2026-11-30T08:50:00.000Z",
      "status": "on_sale",
      "priceFromAmount": 75000,
      "availableSeats": 8
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 1, "totalPages": 1 }
}
```

For full price breakdown (`seatPrices[]`) and total seats of one showtime, call `GET /api/v1/showtimes/{showtimeId}`.

### Step 2 – View the seat map

```http
GET /api/v1/showtimes/5b1d2c9e-6a41-4f0e-8d3a-0c7f1e2a9b04/seats
```

The BE returns `200` (abbreviated; the real response contains every seat of the auditorium):

```json
{
  "data": {
    "showtimeId": "5b1d2c9e-6a41-4f0e-8d3a-0c7f1e2a9b04",
    "showtimeStatus": "on_sale",
    "auditorium": { "id": "4444…", "name": "Phòng 01" },
    "rows": 3,
    "columns": 4,
    "seats": [
      { "id": "e1a0…0001", "rowLabel": "A", "seatNumber": "01", "label": "A01", "rowPosition": 1, "columnPosition": 1, "type": "standard", "capacity": 1, "priceAmount": 75000, "status": "held", "heldByMe": false },
      { "id": "e1a0…0005", "rowLabel": "B", "seatNumber": "01", "label": "B01", "rowPosition": 2, "columnPosition": 1, "type": "vip", "capacity": 1, "priceAmount": 95000, "status": "available", "heldByMe": false },
      { "id": "e1a0…0006", "rowLabel": "B", "seatNumber": "02", "label": "B02", "rowPosition": 2, "columnPosition": 2, "type": "vip", "capacity": 1, "priceAmount": 95000, "status": "available", "heldByMe": false },
      { "id": "e1a0…0009", "rowLabel": "C", "seatNumber": "01", "label": "C01", "rowPosition": 3, "columnPosition": 1, "type": "couple", "capacity": 2, "priceAmount": 160000, "status": "booked", "heldByMe": false }
    ]
  }
}
```

- `type`: `standard` | `vip` | `couple` (a `couple` seat has `capacity: 2`, occupies `columnPosition` and `columnPosition + 1`, and its `priceAmount` covers the pair).
- `status`: `available` | `held` | `booked`. Holds with `expires_at < now` are treated as `available` immediately (lazy expiry).
- While choosing seats, the FE polls this endpoint every **5 seconds**; WebSocket real-time updates belong to the extension group.

### Step 3 – Hold seats (7-minute countdown starts)

```http
POST /api/v1/showtimes/5b1d2c9e-6a41-4f0e-8d3a-0c7f1e2a9b04/holds
Content-Type: application/json

{ "seatIds": ["e1a0…0005", "e1a0…0006"] }
```

The BE returns `201` (with `Location: /api/v1/holds/{id}` and `Date` header):

```json
{
  "data": {
    "id": "9d2f7a40-1c3e-4b8a-a6d5-7e0b3f1c2a55",
    "showtimeId": "5b1d2c9e-6a41-4f0e-8d3a-0c7f1e2a9b04",
    "status": "active",
    "bookingToken": "bk_3Qx9vLm2Kp8Rt5Yn7Wz1Ac4Df6Gh0Jk",
    "seats": [
      { "id": "e1a0…0005", "label": "B01", "type": "vip", "capacity": 1, "priceAmount": 95000 },
      { "id": "e1a0…0006", "label": "B02", "type": "vip", "capacity": 1, "priceAmount": 95000 }
    ],
    "totalCapacity": 2,
    "seatsAmount": 190000,
    "createdAt": "2026-11-30T03:00:00.000Z",
    "expiresAt": "2026-11-30T03:07:00.000Z"
  }
}
```

- The FE stores `holdId` and `bookingToken` in **`sessionStorage`** (tab-scoped, cleared once booking reaches `confirmed`/`cancelled`/`expired`) to recover checkout state on page reload via `GET /api/v1/holds/{holdId}`. *(Access tokens remain in memory only.)*
- The hold lasts **7 minutes** by default (`HOLD_TTL_SECONDS=420`), capped at `showtime.startTime`. The countdown runs through combos → contact details → payment.
- Before creating a booking, the user may replace seats atomically via `PUT /api/v1/holds/{holdId}` (preserving the original `expiresAt`) or release the hold immediately via `DELETE /api/v1/holds/{holdId}` (`204`, status `released`).
- Holding is **all or nothing**: on error (`409 SEAT_ALREADY_HELD`, `422 ORPHAN_SEAT_NOT_ALLOWED`, `422 SEAT_LIMIT_EXCEEDED`), no seat is held and any existing hold remains intact.

### Step 4 – Choose snacks (optional, chain-wide)

```http
GET /api/v1/combos
```

```json
{
  "data": [
    { "id": "f7b3…0001", "name": "Combo đơn", "description": "1 bắp vừa + 1 nước", "priceAmount": 55000 }
  ],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 1, "totalPages": 1 }
}
```

Combos are chain-wide (`is_active = true`), max **10** per combo. Selections stay in FE state until step 5.

### Step 5 – Create the booking (after entering contact details)

```http
POST /api/v1/bookings
X-Booking-Token: bk_3Qx9vLm2Kp8Rt5Yn7Wz1Ac4Df6Gh0Jk
Idempotency-Key: 8a1f6c2e-4d7b-4b19-9e3a-5c0d2f7e1b64
Content-Type: application/json

{
  "holdId": "9d2f7a40-1c3e-4b8a-a6d5-7e0b3f1c2a55",
  "contact": { "fullName": "Nguyễn Văn An", "email": "guest08@example.test", "phone": "0901000008" },
  "combos": [ { "comboId": "f7b3…0001", "quantity": 1 } ],
  "expectedTotalAmount": 245000
}
```

The BE returns `201` (with `Location: /api/v1/bookings/{id}`):

```json
{
  "data": {
    "id": "0a8e5d71-92bc-4c13-b0f4-6d1e7a3c8b22",
    "bookingCode": "CB7K3M9P",
    "status": "pending_payment",
    "showtime": { "id": "5b1d2c9e-…", "movieTitle": "Bí mật thành phố", "cinemaName": "Cinema Quận 1", "auditoriumName": "Phòng 01", "format": "2D", "startTime": "2026-11-30T07:00:00.000Z" },
    "seats": [
      { "id": "e1a0…0005", "label": "B01", "type": "vip", "capacity": 1, "priceAmount": 95000 },
      { "id": "e1a0…0006", "label": "B02", "type": "vip", "capacity": 1, "priceAmount": 95000 }
    ],
    "combos": [ { "comboId": "f7b3…0001", "name": "Combo đơn", "quantity": 1, "unitAmount": 55000, "lineAmount": 55000 } ],
    "seatsAmount": 190000,
    "combosAmount": 55000,
    "totalAmount": 245000,
    "contact": { "fullName": "Nguyễn Văn An", "email": "guest08@example.test", "phone": "0901000008" },
    "payment": null,
    "refundStatus": "none",
    "refundedAmount": 0,
    "tickets": [],
    "paymentDueAt": "2026-11-30T03:07:00.000Z",
    "paidAt": null,
    "cancelledAt": null,
    "createdAt": "2026-11-30T03:02:00.000Z"
  }
}
```

- **Prices are computed and locked by the BE** (snapshotted into `booking_seats.unit_price` and `booking_combos.unit_price`). If `expectedTotalAmount` differs from the recalculated server total, BE returns `409 PRICE_CHANGED` with refreshed amounts in `details`.
- `paymentDueAt` equals the hold's `expiresAt`: creating a booking does **not** extend the countdown.
- Booking creation does **not** carry payment `method`.

### Step 6 – Pay (simulated Payment Service) & poll result

```http
POST /api/v1/bookings/0a8e5d71-92bc-4c13-b0f4-6d1e7a3c8b22/payments
X-Booking-Token: bk_3Qx9vLm2Kp8Rt5Yn7Wz1Ac4Df6Gh0Jk
Idempotency-Key: 2f4c1a9e-7b30-4e55-8a1d-9c6b0e3d7f41
Content-Type: application/json

{ "method": "mock_card" }
```

Allowed `method` values: `mock_card` | `mock_wallet`. The BE calls Payment Service (`POST /internal/payments`) and returns `202 Accepted`:

```json
{
  "data": {
    "paymentId": "d3c1b8f0-5a27-4e69-9b04-1f8e2a6c7d90",
    "bookingId": "0a8e5d71-92bc-4c13-b0f4-6d1e7a3c8b22",
    "method": "mock_card",
    "status": "pending",
    "totalAmount": 245000,
    "expiresAt": "2026-11-30T03:07:00.000Z",
    "instructions": null
  }
}
```

The Payment Service sends the result asynchronously to Core's HMAC-signed webhook (`POST /internal/webhooks/payments`; **the FE never receives webhooks**). The FE polls:

```http
GET /api/v1/bookings/0a8e5d71-92bc-4c13-b0f4-6d1e7a3c8b22
X-Booking-Token: bk_3Qx9vLm2Kp8Rt5Yn7Wz1Ac4Df6Gh0Jk
```

every **2 seconds** for up to **30 seconds**, then every **5 seconds** until `paymentDueAt`, stopping when `payment.status` is `succeeded`/`failed`/`expired`, or when booking `status` is no longer `pending_payment`.

On timely success (`now <= paymentDueAt`), `status` becomes `confirmed` and 1 ticket per booked seat (1 per couple seat) is issued:

```json
{
  "data": {
    "id": "0a8e5d71-92bc-4c13-b0f4-6d1e7a3c8b22",
    "bookingCode": "CB7K3M9P",
    "status": "confirmed",
    "totalAmount": 245000,
    "payment": { "id": "d3c1b8f0-…", "method": "mock_card", "status": "succeeded", "failureCode": null },
    "refundStatus": "none",
    "refundedAmount": 0,
    "paidAt": "2026-11-30T03:03:41.000Z",
    "tickets": [
      { "id": "7e2b…0001", "qrToken": "tk_9X4mQ2pL8vR1nK6w", "seatLabel": "B01", "status": "issued", "issuedAt": "2026-11-30T03:03:41.000Z", "checkedInAt": null },
      { "id": "7e2b…0002", "qrToken": "tk_3Z8pW5mN2cH7jD4r", "seatLabel": "B02", "status": "issued", "issuedAt": "2026-11-30T03:03:41.000Z", "checkedInAt": null }
    ]
  }
}
```

*(abbreviated; the real response contains every field from step 5).*

- **Payment failed:** booking stays `pending_payment`, `payment.status = "failed"`. While the hold is valid, the FE allows retrying (optionally with another `method`) using a **new** `Idempotency-Key`. While a payment is `pending`, starting another returns `409 PAYMENT_IN_PROGRESS`.
- **Late webhook (no grace period):** if `payment.succeeded` arrives after `paymentDueAt`, Core marks booking `expired` (`payment: null`, `paidAt: null`, `tickets: []`), triggers automatic 100% refund (`reason: payment_expired`), and dispatches `booking_payment_expired` + `refund_confirmation` emails.
- **E-ticket email:** dispatched by the Notification Service after confirmation; **the FE never calls the Notification Service**.

### Step 7 – Public lookup & guest cancellation (later)

Lookup requires **both `bookingCode` and `email`** (rate-limited: 5 req / 15 min per IP; response sets `Cache-Control: no-store`):

```http
POST /api/v1/bookings/lookup
Content-Type: application/json

{ "bookingCode": "CB7K3M9P", "email": "guest08@example.test" }
```

The BE returns `200` (personal data masked; `tickets` shows check-in status **without `qrToken`**):

```json
{
  "data": {
    "bookingCode": "CB7K3M9P",
    "status": "confirmed",
    "showtime": { "movieTitle": "Bí mật thành phố", "cinemaName": "Cinema Quận 1", "auditoriumName": "Phòng 01", "format": "2D", "startTime": "2026-11-30T07:00:00.000Z" },
    "seats": [
      { "label": "B01", "type": "vip", "capacity": 1 },
      { "label": "B02", "type": "vip", "capacity": 1 }
    ],
    "combos": [
      { "name": "Combo đơn", "quantity": 1, "unitAmount": 55000, "lineAmount": 55000 }
    ],
    "totalAmount": 245000,
    "contact": { "fullName": "N*** V** A*", "email": "g******@example.test", "phone": "090****008" },
    "refundStatus": "none",
    "refundedAmount": 0,
    "tickets": [
      { "seatLabel": "B01", "status": "issued" },
      { "seatLabel": "B02", "status": "issued" }
    ],
    "canCancel": true,
    "paidAt": "2026-11-30T03:03:41.000Z",
    "cancelledAt": null
  }
}
```

Only `confirmed` and `cancelled` bookings are eligible for public lookup. An unknown code, mismatching email, or ineligible status (`pending_payment`/`expired`) all return the exact same `404 NOT_FOUND`.

**Guest cancellation** (eligible when `confirmed`, showtime `on_sale`, no ticket `used`, and ≥ 120 minutes before `startTime`):

```http
POST /api/v1/bookings/cancellation
Idempotency-Key: 5c9d2e1a-3b4f-4a6c-8d0e-1f2a3b4c5d6e
Content-Type: application/json

{ "bookingCode": "CB7K3M9P", "email": "guest08@example.test" }
```

Returns `200` with `status: "cancelled"`, `refundStatus: "pending"` (or `"succeeded"`), and `refundedAmount` (100% simulated refund). Outside policy returns `422 CANCELLATION_NOT_ALLOWED`.

---

## 7. Guests and ownership

- `bookingToken` is an opaque random string issued by `POST /showtimes/{id}/holds`; the BE stores only its hash (`seat_holds.hold_token_hash`). The FE keeps `holdId` and `bookingToken` in **`sessionStorage`** (tab-scoped) and clears them once the booking ends.
- Once the booking enters a terminal state (`confirmed`, `cancelled`, `expired`), `X-Booking-Token` can **no longer perform mutations** and remains valid read-only for `GET /bookings/{bookingId}` only within a bounded window (30 minutes from hold creation) so final polling receives the outcome and `qrToken`s.
- Logged-in customers: ownership is determined by `userId` in the access token; `bookingToken` is `null` and `X-Booking-Token` is not required.
- Missing or mismatched token on protected booking/hold endpoints returns `404 NOT_FOUND` (does not reveal whether the resource exists).

---

## 8. Frozen decisions for v1.0

1. **Seat-hold countdown:** Starts when seats are held (`POST /showtimes/{id}/holds`) and runs through payment. Default TTL is **7 minutes** (`HOLD_TTL_SECONDS=420`), capped at `showtime.startTime`. No payment grace period.
2. **QR code:** **1 QR per booked seat** (1 per couple seat); content is `qrToken` (no PII). FE renders QR on the post-payment screen; Notification Service generates QR images for email. Public guest lookup **never** returns `qrToken`. Resend-ticket endpoint is out of scope for Guest v1.
3. **Guest mechanism:** `X-Booking-Token` stored hashed on BE (`seat_holds.hold_token_hash`) and kept in FE `sessionStorage`; public lookup and guest cancellation both require `bookingCode` + `email`.
4. **Limits & seat rules:** Max **8 seating capacity** per hold (`standard`/`vip` = 1, `couple` = 2); max **10** per combo; chain-wide combos (`GET /combos`); orphan-seat rule blocks leaving exactly 1 isolated `available` seat between two occupied/selected seats in one row without an aisle (row edges/aisles excluded; mixing seat types allowed). `unavailable` seat status and `showtimes.language` are out of scope for v1.
5. **Lifecycle & state machine:** Full transitions across `seat_holds`, `showtime_seats`, `bookings`, `payments`/`refunds`, and `tickets` (including late-webhook auto-refund and 120-minute cancellation policy) are defined in [docs/api/booking-state-machine.md](docs/api/booking-state-machine.md).
