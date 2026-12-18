import nodemailer from 'nodemailer';
import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { renderBookingConfirmation } from '../templates/booking-confirmation.template.js';
import { ApiError } from '../utils/api-error.js';

function createQrAttachments(tickets) {
  return Promise.all(tickets.map(async ({ seatLabel, qrToken }, index) => ({
    filename: `ticket-${index + 1}-${seatLabel.replace(/[^a-z0-9_-]/gi, '_')}.png`,
    contentType: 'image/png',
    content: await QRCode.toBuffer(qrToken, { errorCorrectionLevel: 'M' }),
  })));
}

export class NotificationService {
  constructor({ transporter, from, logger, clock = () => new Date() }) {
    this.transporter = transporter;
    this.from = from;
    this.logger = logger;
    this.clock = clock;
  }

  async sendBookingConfirmation(payload, requestId) {
    const content = renderBookingConfirmation(payload);
    const attachments = payload.tickets ? await createQrAttachments(payload.tickets) : null;
    try {
      const info = await this.transporter.sendMail({
        from: this.from,
        to: payload.recipient.email,
        subject: content.subject,
        text: content.text,
        html: content.html,
        ...(attachments ? { attachments } : {}),
      });
      const acceptedAt = this.clock().toISOString();
      this.logger.info({ requestId, messageId: info.messageId }, 'Booking confirmation email accepted by SMTP');
      return { status: 'accepted', messageId: info.messageId, acceptedAt };
    } catch (error) {
      this.logger.warn({ requestId, smtpCode: error?.code ?? 'SMTP_ERROR' }, 'Booking confirmation email rejected by SMTP');
      throw new ApiError(502, 'UPSTREAM_UNAVAILABLE', 'SMTP service is temporarily unavailable');
    }
  }

  async sendEmailVerification({ email, url }) {
    try {
      await this.transporter.sendMail({
        from: this.from,
        to: email,
        subject: 'Xác thực email CineVibe',
        text: `Mở liên kết sau để xác thực email cho tài khoản CineVibe. Liên kết có hiệu lực 30 phút.\n\n${url}`,
      });
    } catch {
      throw new ApiError(502, 'UPSTREAM_UNAVAILABLE', 'SMTP service is temporarily unavailable');
    }
  }
}

export function createNotificationService({ logger }) {
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    ...(env.SMTP_USER && env.SMTP_PASS ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
  });
  return new NotificationService({ transporter, from: env.SMTP_FROM, logger });
}