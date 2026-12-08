# services/notification

Sends booking confirmation emails through SMTP. Local development uses Mailpit. Pass optional `tickets` to attach one QR image per booked seat.

- Port: `3003` · Database: none · Health: `GET /health`
- `src/` layout: `config/`, `routes/`, `controllers/`, `services/`, `middlewares/`, `templates/`, `utils/`.
- Run: `npm run dev` · Test: `npm test` · Lint: `npm run lint`

## Endpoints
| Method | Path | Description |
|---|---|---|
| GET | `/health` | Liveness check |
| POST | `/api/v1/internal/notifications/booking-confirmation` | Send a booking confirmation email (requires `X-Api-Key`) |

## Configuration

Copy the root `.env.example` to `.env`. The required Notification settings are `INTERNAL_API_KEY`,
`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, and `SMTP_FROM`. Replace the development API key outside local use.

## Try the endpoint

Start Mailpit and the service with `docker compose up -d --build mailpit notification`, then run:

```bash
curl -i -X POST http://localhost:3003/api/v1/internal/notifications/booking-confirmation \
  -H "Content-Type: application/json" \
  -H "X-Api-Key: local-notification-api-key-change-me" \
  -d '{
    "recipient":{"email":"guest08@example.test","fullName":"Nguyễn Văn An"},
    "bookingCode":"CB7K3M9P",
    "showtime":{"movieTitle":"Bí mật thành phố","cinemaName":"Cinema Quận 1","auditoriumName":"Phòng 01","format":"2D","startTime":"2026-11-30T07:00:00.000Z"},
    "seatLabels":["B01","B02"],
    "tickets":[{"seatLabel":"B01","qrToken":"tk_demo_B01"},{"seatLabel":"B02","qrToken":"tk_demo_B02"}]
  }'
```

The service returns `202` after SMTP accepts the message. Open Mailpit at http://localhost:8025 to inspect
the Vietnamese plain-text and HTML versions and download the QR images. Requests without `tickets` still work.
With Notification and Mailpit running on the default ports and dev dependencies installed, run
`node services/notification/scripts/check-mailpit-qr.js` from the repo root to verify both PNGs through the Mailpit API.
The full contract is in `docs/api/openapi-guest-booking-v1.yaml`.
