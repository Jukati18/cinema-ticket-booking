import { createHmac, randomUUID } from 'node:crypto';

const API = process.env.API_URL ?? 'http://localhost:3001';
const targets = {
  web: process.env.WEB_URL ?? 'http://localhost:5173',
  api: `${API}/health`,
  payment: `${process.env.PAYMENT_URL ?? 'http://localhost:3002'}/health`,
  notification: `${process.env.NOTIFICATION_URL ?? 'http://localhost:3003'}/health`,
};
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? 'local-development-webhook-secret-change-me-32';

const check = (condition, message) => {
  if (!condition) { console.error(`FAIL ${message}`); process.exit(1); }
  console.log(`ok   ${message}`);
};
const call = async (url, init = {}) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), ...init });
  return { res, body: await res.json().catch(() => null) };
};
const json = (token, extra = {}) => ({
  'Content-Type': 'application/json', 'X-Booking-Token': token, 'Idempotency-Key': randomUUID(), ...extra,
});
const sign = (secret, rawBody) => {
  const timestamp = String(Math.floor(Date.now() / 1000));
  return { 'X-Webhook-Timestamp': timestamp, 'X-Webhook-Signature': createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex') };
};

for (const [name, url] of Object.entries(targets)) {
  check((await fetch(url, { signal: AbortSignal.timeout(8000) })).ok, `${name} is reachable`);
}

// 1. Hold a seat (try several standard seats; some demo seats are already taken).
const { body: shows } = await call(`${API}/api/v1/showtimes?pageSize=10`);
let hold;
for (const show of shows.data) {
  const { body: map } = await call(`${API}/api/v1/showtimes/${show.id}/seats`);
  const candidates = map.data.seats.filter((s) => s.type === 'standard' && s.status === 'available').slice(0, 5);
  for (const seat of candidates) {
    const { res, body } = await call(`${API}/api/v1/showtimes/${show.id}/holds`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seatIds: [seat.id] }),
    });
    if (res.status === 201) { hold = body.data; break; }
  }
  if (hold) break;
}
check(hold?.bookingToken, 'seat hold created');

// 2. Booking, then payment (api -> payment with the service token).
const token = hold.bookingToken;
const contact = { fullName: 'Smoke Test', email: 'smoke@example.test', phone: '0900000000' };
const booking = await call(`${API}/api/v1/bookings`, {
  method: 'POST', headers: json(token), body: JSON.stringify({ holdId: hold.id, contact, combos: [] }),
});
check(booking.res.status === 201, 'booking created as pending_payment');
const bookingId = booking.body.data.id;
const payment = await call(`${API}/api/v1/bookings/${bookingId}/payments`, {
  method: 'POST', headers: json(token), body: JSON.stringify({ method: 'mock_card' }),
});
check(payment.res.status === 202, 'payment accepted by the payment service');

// 3. Wait for the signed webhook to confirm the booking.
let status;
for (let i = 0; i < 20 && status !== 'confirmed'; i += 1) {
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const { body } = await call(`${API}/api/v1/bookings/${bookingId}`, { headers: { 'X-Booking-Token': token } });
  status = body?.data?.status;
  if (status === 'confirmed') check(body.data.tickets.length > 0, 'tickets were issued');
}
check(status === 'confirmed', 'booking confirmed through the HMAC webhook');

// 4. Webhook security: forged signature and replay.
const webhookUrl = `${API}/api/v1/internal/webhooks/payments`;
const event = JSON.stringify({
  eventId: randomUUID(), eventType: 'payment.failed', bookingId, paymentId: randomUUID(),
  refundId: null, totalAmount: 1, failureCode: 'PAYMENT_FAILED', occurredAt: new Date().toISOString(),
});
const post = (headers) => call(webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: event });
check((await post(sign('wrong-secret-wrong-secret-wrong-secret!', event))).res.status === 401, 'forged signature rejected');
const first = await post(sign(WEBHOOK_SECRET, event));
const replay = await post(sign(WEBHOOK_SECRET, event));
check(first.body?.data?.duplicate === false && replay.body?.data?.duplicate === true, 'replayed eventId ignored');
console.log('Smoke test passed.');