import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { NotificationService } from '../src/services/notification.service.js';
import { createLogger } from '../src/utils/logger.js';

const apiKey = 'test-notification-api-key';
const payload = {
  recipient: { email: 'Guest08@Example.test', fullName: 'Nguyễn Văn An' },
  bookingCode: 'CB7K3M9P',
  showtime: {
    movieTitle: 'Bí mật thành phố',
    cinemaName: 'Cinema Quận 1',
    auditoriumName: 'Phòng 01',
    format: '2D',
    startTime: '2026-11-30T07:00:00.000Z',
  },
  seatLabels: ['B01', 'B02'],
};

function quietLogger() {
  return createLogger({ write() {} });
}

function appWithService(notificationService) {
  return createApp({ notificationService, apiKey, logger: quietLogger() });
}

describe('POST /api/v1/internal/notifications/booking-confirmation', () => {
  it('accepts a valid request and returns the SMTP result', async () => {
    const notificationService = {
      sendBookingConfirmation: vi.fn().mockResolvedValue({
        status: 'accepted',
        messageId: '<message-1@cinema.local>',
        acceptedAt: '2026-12-04T10:00:00.000Z',
      }),
    };

    const res = await request(appWithService(notificationService))
      .post('/api/v1/internal/notifications/booking-confirmation')
      .set('X-Api-Key', apiKey)
      .send(payload);

    expect(res.status).toBe(202);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body.data).toEqual({
      status: 'accepted',
      messageId: '<message-1@cinema.local>',
      acceptedAt: '2026-12-04T10:00:00.000Z',
    });
    expect(notificationService.sendBookingConfirmation).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: { email: 'guest08@example.test', fullName: 'Nguyễn Văn An' } }),
      res.headers['x-request-id'],
    );
  });

  it.each([
    ['missing', undefined],
    ['wrong', 'wrong-notification-key'],
  ])('rejects a %s API key', async (_label, suppliedKey) => {
    const notificationService = { sendBookingConfirmation: vi.fn() };
    let call = request(appWithService(notificationService))
      .post('/api/v1/internal/notifications/booking-confirmation')
      .send(payload);
    if (suppliedKey) call = call.set('X-Api-Key', suppliedKey);

    const res = await call;

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_API_KEY');
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
    expect(notificationService.sendBookingConfirmation).not.toHaveBeenCalled();
  });

  it.each([
    ['unknown field', { ...payload, role: 'admin' }, 'body'],
    ['invalid email', { ...payload, recipient: { ...payload.recipient, email: 'invalid' } }, 'recipient.email'],
    ['invalid booking code', { ...payload, bookingCode: 'INVALID1' }, 'bookingCode'],
    ['empty seats', { ...payload, seatLabels: [] }, 'seatLabels'],
    ['too many seats', { ...payload, seatLabels: Array.from({ length: 9 }, (_, index) => `A${index + 1}`) }, 'seatLabels'],
    ['invalid start time', { ...payload, showtime: { ...payload.showtime, startTime: 'tomorrow' } }, 'showtime.startTime'],
  ])('returns validation details for %s', async (_label, body, field) => {
    const notificationService = { sendBookingConfirmation: vi.fn() };
    const res = await request(appWithService(notificationService))
      .post('/api/v1/internal/notifications/booking-confirmation')
      .set('X-Api-Key', apiKey)
      .send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
    expect(notificationService.sendBookingConfirmation).not.toHaveBeenCalled();
  });

  it('maps an SMTP rejection to the common 502 error envelope', async () => {
    const service = new NotificationService({
      transporter: { sendMail: vi.fn().mockRejectedValue(Object.assign(new Error('contains secret'), { code: 'ECONNREFUSED' })) },
      from: 'Cinema Booking <no-reply@cinema.local>',
      logger: { info: vi.fn(), warn: vi.fn() },
    });

    const res = await request(appWithService(service))
      .post('/api/v1/internal/notifications/booking-confirmation')
      .set('X-Api-Key', apiKey)
      .send(payload);

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('UPSTREAM_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toContain('contains secret');
  });
});

describe('NotificationService', () => {
  it('sends text and escaped HTML without a QR attachment', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: '<message-2@cinema.local>' });
    const service = new NotificationService({
      transporter: { sendMail },
      from: 'Cinema Booking <no-reply@cinema.local>',
      logger: { info: vi.fn(), warn: vi.fn() },
      clock: () => new Date('2026-12-04T10:00:00.000Z'),
    });
    const unsafePayload = {
      ...payload,
      recipient: { ...payload.recipient, fullName: '<script>alert(1)</script>' },
      showtime: { ...payload.showtime, movieTitle: 'Phim <mẫu>' },
    };

    const result = await service.sendBookingConfirmation(unsafePayload, 'request-1');

    expect(result).toEqual({
      status: 'accepted',
      messageId: '<message-2@cinema.local>',
      acceptedAt: '2026-12-04T10:00:00.000Z',
    });
    const message = sendMail.mock.calls[0][0];
    expect(message.to).toBe('Guest08@Example.test');
    expect(message.subject).toContain('CB7K3M9P');
    expect(message.text).toContain('Cinema Quận 1');
    expect(message.text).toContain('B01, B02');
    expect(message.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(message.html).toContain('Phim &lt;mẫu&gt;');
    expect(message).not.toHaveProperty('attachments');
  });
});
