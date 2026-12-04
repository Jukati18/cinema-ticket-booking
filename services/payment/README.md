# services/payment

Simulated payment service. Core calls it server-to-server; it reports results back to Core with HMAC-signed webhooks.

- Port: `3002` · Health: `GET /health` · Internal API prefix: `/api/v1/internal`
- `src/` layout: `config/`, `routes/`, `controllers/`, `services/`, `middlewares/`, `repositories/`, `schemas/`, `utils/`.
- Run: `npm run dev` · Test: `npm test` · Lint: `npm run lint`
- Storage is in-memory for now (restart loses transactions). Moving to the `cinema_payment` database with Knex is a separate task.

## Endpoints
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | none | Liveness check |
| POST | `/api/v1/internal/payments` | API key or service token | Create a simulated payment (`202`, status `pending`) |
| POST | `/api/v1/internal/refunds` | API key or service token | Refund 100% of a succeeded payment (`202`, status `pending`) |

Both POST endpoints require an `Idempotency-Key` (UUID). The same key with the same payload returns the original record; a different payload returns `422 IDEMPOTENCY_KEY_CONFLICT`.

## Simulated lifecycle
1. A payment starts as `pending`.
2. After `PAYMENT_SIMULATION_DELAY_MS` it becomes `succeeded` and Core receives `payment.succeeded`.
3. If `expiresAt` comes first it becomes `expired` and Core receives `payment.expired`.
4. With `X-Demo-Scenario: failed` (only when `PAYMENT_ALLOW_DEMO_SCENARIOS=true`) it becomes `failed` and Core receives `payment.failed`.
5. Refunds follow the same pattern with `refund.succeeded` / `refund.failed`.

## Server-to-server security
| Mechanism | Details |
|---|---|
| API key | `X-Api-Key`, compared in constant time (SHA-256 digests + `timingSafeEqual`). |
| Service token | `Authorization: Bearer <JWT>`, Ed25519 (`EdDSA` only). Checks `iss`, `aud`, `exp`, lifetime ≤ 60 s and scope `payments:write`. Bad token → `401 INVALID_API_KEY`, missing scope → `403 FORBIDDEN`. |
| Webhook | Headers `X-Webhook-Timestamp` (unix seconds) and `X-Webhook-Signature` = hex `HMAC-SHA256(WEBHOOK_SECRET, "<timestamp>.<raw body>")`. The body contains a unique `eventId`. Core must reject signatures that do not match, timestamps more than 5 minutes off (`WEBHOOK_TIMESTAMP_EXPIRED`) and already processed `eventId`s (answer `200 { duplicate: true }`). |

Failed deliveries are retried up to 3 times (network error, 5xx, 429) with the same `eventId` and a fresh timestamp.
`verifyWebhook` and `createReplayGuard` in `src/utils/webhook-signature.js` are the reference verification for Core.

## Environment variables
| Variable | Default (dev) | Description |
|---|---|---|
| `PAYMENT_API_KEY` | dev key | Shared secret for Core calls (≥ 32 chars). |
| `WEBHOOK_SECRET` | dev secret | HMAC key for webhooks (≥ 32 chars). |
| `WEBHOOK_TARGET_URL` | `http://localhost:3001/api/v1/internal/webhooks/payments` | Core webhook endpoint. |
| `SERVICE_TOKEN_PUBLIC_KEY` | empty | Ed25519 public key (PEM, `\n` for newlines). Empty disables service tokens. |
| `SERVICE_TOKEN_ISSUER` / `SERVICE_TOKEN_AUDIENCE` | `cinema-core` / `payment-service` | Expected token claims. |
| `PAYMENT_SIMULATION_DELAY_MS` | `2000` | Delay before the simulated result. |
| `PAYMENT_ALLOW_DEMO_SCENARIOS` | `false` | Allow `X-Demo-Scenario`. Must be `false` in production. |

Production refuses to start with the development key or secret, or with demo scenarios enabled.

Generate an Ed25519 key pair (keep the private key only in Core's environment, never commit it):
```bash
node -e "const {generateKeyPairSync}=require('node:crypto');const k=generateKeyPairSync('ed25519');console.log('PUBLIC='+k.publicKey.export({type:'spki',format:'pem'}).replace(/\n/g,'\\\\n'));console.log('PRIVATE='+k.privateKey.export({type:'pkcs8',format:'pem'}).replace(/\n/g,'\\\\n'))"
```