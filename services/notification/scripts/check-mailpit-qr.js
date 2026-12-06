import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

const notificationUrl = process.env.NOTIFICATION_URL ?? 'http://localhost:3003';
const mailpitUrl = process.env.MAILPIT_URL ?? 'http://localhost:8025';
const apiKey = process.env.INTERNAL_API_KEY ?? 'local-notification-api-key-change-me';
const tickets = [
  { seatLabel: 'B01', qrToken: 'tk_demo_B01' },
  { seatLabel: 'B02', qrToken: 'tk_demo_B02' },
];
const marker = randomUUID();
const movieTitle = `Mailpit QR smoke ${marker}`;

async function fetchOk(url, options) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5_000), ...options });
  assert.ok(response.ok, `Unexpected HTTP ${response.status} from ${new URL(url).pathname}`);
  return response;
}

const sent = await fetchOk(`${notificationUrl}/api/v1/internal/notifications/booking-confirmation`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Api-Key': apiKey },
  body: JSON.stringify({
    recipient: { email: 'guest-qr@example.test', fullName: 'QR smoke test' },
    bookingCode: 'CB7K3M9P',
    showtime: {
      movieTitle, cinemaName: 'Cinema Quận 1', auditoriumName: 'Phòng 01',
      startTime: '2026-11-30T07:00:00.000Z', format: '2D',
    },
    seatLabels: tickets.map(({ seatLabel }) => seatLabel),
    tickets,
  }),
});
assert.equal(sent.status, 202);

let message;
for (let attempt = 0; attempt < 20; attempt += 1) {
  const { messages } = await (await fetchOk(`${mailpitUrl}/api/v1/messages`)).json();
  message = messages?.find(({ Subject }) => Subject?.includes(marker));
  if (message) break;
  await delay(500);
}
assert.ok(message, 'Matching booking confirmation did not appear in Mailpit');
const messageUrl = `${mailpitUrl}/api/v1/message/${encodeURIComponent(message.ID)}`;
const { Attachments } = await (await fetchOk(messageUrl)).json();
assert.equal(Attachments?.length, tickets.length, 'Expected one attachment per seat');

for (const [index, { seatLabel, qrToken }] of tickets.entries()) {
  const part = Attachments.find(({ FileName }) => FileName === `ticket-${index + 1}-${seatLabel}.png`);
  assert.ok(part?.PartID, `Missing PNG for seat ${seatLabel}`);
  const response = await fetchOk(`${messageUrl}/part/${encodeURIComponent(part.PartID)}`);
  const { data, width, height } = PNG.sync.read(Buffer.from(await response.arrayBuffer()));
  const qr = jsQR(new Uint8ClampedArray(data), width, height);
  assert.ok(qr?.data === qrToken, `QR did not match expected content for seat ${seatLabel}`);
}
console.log('Mailpit received the confirmation and both seat QR images decoded correctly.');
