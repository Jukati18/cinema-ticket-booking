import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { renderBookingConfirmation } from '../templates/booking-confirmation.template.js';
import { ApiError } from '../utils/api-error.js';

export class NotificationService {
  constructor({ transporter, from, logger, clock = () => new Date() }) {
    this.transporter = transporter;
    this.from = from;
    this.logger = logger;
    this.clock = clock;
  }

  async sendBookingConfirmation(payload, requestId) {
    const content = renderBookingConfirmation(payload);
    try {
      const info = await this.transporter.sendMail({
        from: this.from,
        to: payload.recipient.email,
        subject: content.subject,
        text: content.text,
        html: content.html,
      });
      const acceptedAt = this.clock().toISOString();
      this.logger.info({ requestId, messageId: info.messageId }, 'Booking confirmation email accepted by SMTP');
      return { status: 'accepted', messageId: info.messageId, acceptedAt };
    } catch (error) {
      this.logger.warn({ requestId, smtpCode: error?.code ?? 'SMTP_ERROR' }, 'Booking confirmation email rejected by SMTP');
      throw new ApiError(502, 'UPSTREAM_UNAVAILABLE', 'SMTP service is temporarily unavailable');
    }
  }
}

export function createNotificationService({ logger }) {
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
  });
  return new NotificationService({ transporter, from: env.SMTP_FROM, logger });
}
