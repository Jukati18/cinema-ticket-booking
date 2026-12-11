import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

const api = process.env.API_URL ?? 'http://localhost:3001';
const mailpit = process.env.MAILPIT_URL ?? 'http://localhost:8025';

async function json(url, { body, headers = {}, status = 200 } = {}) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8_000),
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    headers: { 'Content-Type': 'application/json', ...headers },
  });
  assert.equal(response.status, status, `Unexpected response from ${new URL(url).pathname}`);
  return response.json();
}

async function holdSeat(headers) {
  const { data: showtimes } = await json(`${api}/api/v1/showtimes?pageSize=5`);
  for (const showtime of showtimes) {
    const route = `${api}/api/v1/showtimes/${showtime.id}`;
    const { data: { seats } } = await json(`${route}/seats`);
    for (const seat of seats.filter((s) => s.status === 'available' && s.type === 'standard').slice(0, 5)) {
      const response = await fetch(`${route}/holds`, {
        method: 'POST',
        signal: AbortSignal.timeout(8_000),
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ seatIds: [seat.id] }),
      });
      if (response.status === 201) return (await response.json()).data;
      assert.equal(response.status, 409);
    }
  }
  throw new Error('No available standard seat for the booking email smoke test');
}

async function checkEmail(bookingCode, expectedTickets) {
  let message;
  for (let attempt = 0; attempt < 85; attempt += 1) {
    const { messages } = await json(`${mailpit}/api/v1/messages`);
    const matching = messages?.filter(({ Subject }) => Subject?.includes(bookingCode)) ?? [];
    assert.ok(matching.length <= 1, 'Expected only one confirmation email');
    [message] = matching;
    if (message) break;
    await delay(500);
  }
  assert.ok(message, 'No confirmation email in Mailpit');
  const messageUrl = `${mailpit}/api/v1/message/${encodeURIComponent(message.ID)}`;
  const { Attachments } = await json(messageUrl);
  assert.equal(Attachments?.length, expectedTickets.length);
  for (const ticket of expectedTickets) {
    const part = Attachments.find(({ FileName }) => FileName.endsWith(`-${ticket.seatLabel}.png`));
    assert.ok(part?.PartID, 'No QR attachment for the booked seat');
    const response = await fetch(`${messageUrl}/part/${encodeURIComponent(part.PartID)}`, { signal: AbortSignal.timeout(5_000) });
    assert.ok(response.ok, 'Cannot download QR attachment');
    const { data, width, height } = PNG.sync.read(Buffer.from(await response.arrayBuffer()));
    const code = jsQR(new Uint8ClampedArray(data), width, height);
    assert.ok(code?.data === ticket.qrToken, 'QR did not match the issued ticket');
  }
}

async function checkout(accountHeaders) {
  const hold = await holdSeat(accountHeaders ?? {});
  const headers = accountHeaders ?? { 'X-Booking-Token': hold.bookingToken };
  const contact = {
    fullName: 'Booking email smoke',
    email: `smoke-${randomUUID()}@example.test`,
    phone: '0900000000',
  };
  const { data: booking } = await json(`${api}/api/v1/bookings`, {
    status: 201,
    headers: { ...headers, 'Idempotency-Key': randomUUID() },
    body: { holdId: hold.id, contact, combos: [] },
  });
  const bookingUrl = `${api}/api/v1/bookings/${booking.id}`;
  await json(`${bookingUrl}/payments`, {
    status: 202, headers: { ...headers, 'Idempotency-Key': randomUUID() }, body: { method: 'mock_card' },
  });
  let confirmed;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const { data } = await json(bookingUrl, { headers });
    if (data.status === 'confirmed') {
      confirmed = data;
      break;
    }
    await delay(500);
  }
  assert.ok(confirmed?.tickets?.length > 0, 'Payment did not confirm the booking and issue tickets');
  await checkEmail(confirmed.bookingCode, confirmed.tickets);
  return booking.id;
}

const guestId = await checkout();
console.log('Guest booking confirmed via Payment and has a matching QR in Mailpit.');
const { data: { accessToken } } = await json(`${api}/auth/login`, {
  body: { email: 'an@example.test', password: 'Cinema@123' },
});
const customerHeaders = { Authorization: `Bearer ${accessToken}` };
const customerId = await checkout(customerHeaders);
const { data: history } = await json(`${api}/api/v1/me/bookings`, { headers: customerHeaders });
assert.ok(history.some(({ id, status }) => id === customerId && status === 'confirmed'), 'Paid booking is missing from history');
assert.ok(history.every(({ id }) => id !== guestId), 'Guest booking appeared in customer history');
console.log('Customer booking confirmed, QR verified in Mailpit and history contains the paid booking.');
