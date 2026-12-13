import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { generateBookingCode } from '../repositories/bookings.repository.js';
import { ApiError } from '../utils/api-error.js';
import { buildPaginationMeta } from '../utils/query.js';

const WEBHOOK_MAX_SKEW_SECONDS = 300;
const GUEST_TERMINAL_READ_WINDOW_MS = 30 * 60_000;
const CANCELLATION_CUTOFF_MINUTES = 120;

export function maskName(fullName) {
  return String(fullName ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => (part.length <= 1 ? '*' : `${part[0]}${'*'.repeat(part.length - 1)}`))
    .join(' ');
}

export function maskEmail(email) {
  const str = String(email ?? '').trim();
  const atIdx = str.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = str.slice(0, atIdx);
  const domain = str.slice(atIdx);
  return `${local[0]}${'*'.repeat(Math.max(1, local.length - 1))}${domain}`;
}

export function maskPhone(phone) {
  const str = String(phone ?? '').trim();
  if (str.length <= 6) return '*'.repeat(str.length);
  return `${str.slice(0, 3)}${'*'.repeat(str.length - 6)}${str.slice(-3)}`;
}

export function isBookingCancellable({ bookingStatus, showtimeStatus, showtimeStartsAt, tickets }, now = new Date()) {
  if (bookingStatus !== 'confirmed') return false;
  if (showtimeStatus !== 'on_sale') return false;
  if ((tickets ?? []).some((t) => t.status === 'used')) return false;
  const cutoffMs = new Date(showtimeStartsAt).getTime() - CANCELLATION_CUTOFF_MINUTES * 60_000;
  return now.getTime() <= cutoffMs;
}

export function buildComboLines(requestedCombos, comboRows) {
  const comboMap = new Map(comboRows.map((c) => [c.id, c]));

  return requestedCombos.map((item, idx) => {
    const dbCombo = comboMap.get(item.comboId);
    if (!dbCombo || !dbCombo.is_active) {
      throw new ApiError(422, 'COMBO_NOT_AVAILABLE', 'One or more selected combos are no longer offered', [
        {
          field: `combos[${idx}].comboId`,
          code: 'combo_inactive',
          message: 'Combo is inactive or does not exist',
        },
      ]);
    }
    return {
      comboId: dbCombo.id,
      quantity: item.quantity,
      unitPrice: Number(dbCombo.price),
    };
  });
}

export function calculateBookingTotals({ seatLines, comboLines = [], expectedTotalAmount }) {
  const seatsAmount = seatLines.reduce((sum, s) => sum + Number(s.unitPrice), 0);
  const combosAmount = comboLines.reduce((sum, c) => sum + Number(c.unitPrice) * Number(c.quantity), 0);
  const totalAmount = seatsAmount + combosAmount;

  if (expectedTotalAmount !== undefined && expectedTotalAmount !== totalAmount) {
    throw new ApiError(
      409,
      'PRICE_CHANGED',
      'Ticket or combo prices changed since seat selection; review updated total',
      [
        {
          field: 'expectedTotalAmount',
          code: 'price_changed',
          message: `Updated totalAmount is ${totalAmount}`,
        },
      ],
    );
  }

  return { seatsAmount, combosAmount, totalAmount };
}

function toIsoString(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function hashPayload(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function hashesMatch(hashA, hashB) {
  if (!hashA || !hashB || hashA.length !== 64 || hashB.length !== 64) return false;
  return timingSafeEqual(Buffer.from(hashA, 'utf8'), Buffer.from(hashB, 'utf8'));
}

export function verifyWebhookSignature({ secret, timestamp, signature, rawBody, now = new Date() }) {
  if (!/^\d{10}$/.test(timestamp ?? '') || !/^[a-f0-9]{64}$/.test(signature ?? '')) {
    throw new ApiError(401, 'WEBHOOK_SIGNATURE_INVALID', 'Webhook HMAC signature does not match payload');
  }
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  if (!hashesMatch(signature, expected)) {
    throw new ApiError(401, 'WEBHOOK_SIGNATURE_INVALID', 'Webhook HMAC signature does not match payload');
  }
  const skew = Math.abs(Math.floor(now.getTime() / 1000) - Number(timestamp));
  if (skew > WEBHOOK_MAX_SKEW_SECONDS) {
    throw new ApiError(401, 'WEBHOOK_TIMESTAMP_EXPIRED', 'Webhook timestamp is outside the allowed 5-minute window');
  }
}

function ownerKeyOf(caller) {
  if (caller.userId) return `user:${caller.userId}`;
  if (caller.tokenHash) return `token:${caller.tokenHash}`;
  return 'anonymous';
}

function isHoldOwnedByCaller(hold, caller) {
  if (caller.userId && hold.user_id === caller.userId) return true;
  if (caller.tokenHash && hashesMatch(hold.hold_token_hash, caller.tokenHash)) return true;
  return false;
}

function toBookingDetailDto(row) {
  const paymentMethod = row.payment_method ?? 'mock_card';
  let payment = null;
  if (row.status === 'confirmed' && row.payment_id) {
    payment = {
      id: row.payment_id,
      method: paymentMethod,
      status: 'succeeded',
      failureCode: null,
    };
  } else if (row.status === 'pending_payment') {
    if (row.payment_id) {
      payment = {
        id: row.payment_id,
        method: paymentMethod,
        status: 'pending',
        failureCode: null,
      };
    } else if (row.latestPaymentEvent?.event_type === 'payment.failed') {
      payment = {
        id: row.latestPaymentEvent.payment_id,
        method: paymentMethod,
        status: 'failed',
        failureCode: 'PAYMENT_FAILED',
      };
    }
  } else if (row.status === 'cancelled' && row.payment_id) {
    payment = {
      id: row.payment_id,
      method: paymentMethod,
      status: 'succeeded',
      failureCode: null,
    };
  }

  return {
    id: row.id,
    bookingCode: row.booking_code,
    status: row.status,
    showtime: {
      id: row.showtime_id,
      movieTitle: row.movie_title,
      moviePosterUrl: row.movie_poster_url ?? null,
      cinemaName: row.cinema_name,
      auditoriumName: row.auditorium_name,
      format: row.format,
      startTime: toIsoString(row.starts_at),
    },
    seats: (row.seats ?? []).map((s) => ({
      id: s.id,
      label: `${s.row_label}${s.seat_number}`,
      type: s.seat_type,
      capacity: Number(s.capacity),
      priceAmount: Number(s.unit_price),
    })),
    combos: (row.combos ?? []).map((c) => ({
      comboId: c.combo_id,
      name: c.name,
      quantity: Number(c.quantity),
      unitAmount: Number(c.unit_price),
      lineAmount: Number(c.unit_price) * Number(c.quantity),
    })),
    seatsAmount: Number(row.seats_amount),
    combosAmount: Number(row.combos_amount),
    totalAmount: Number(row.total_amount),
    contact: {
      fullName: row.contact_name,
      email: row.contact_email,
      phone: row.contact_phone,
    },
    payment,
    refundStatus: row.refund_status,
    refundedAmount: Number(row.refunded_amount),
    tickets: (row.tickets ?? []).map((t) => ({
      id: t.id,
      qrToken: t.qr_token,
      seatLabel: `${t.row_label}${t.seat_number}`,
      status: t.status,
      issuedAt: toIsoString(t.issued_at),
      checkedInAt: toIsoString(t.checked_in_at),
    })),
    paymentDueAt: toIsoString(row.payment_due_at),
    paidAt: toIsoString(row.paid_at),
    cancelledAt: toIsoString(row.cancelled_at),
    createdAt: toIsoString(row.created_at),
  };
}

export class BookingsService {
  constructor(bookingsRepository, options = {}) {
    this.bookingsRepository = bookingsRepository;
    this.paymentClient = options.paymentClient;
    this.webhookSecret = options.webhookSecret ?? env.WEBHOOK_SECRET;
    this.logger = options.logger;
  }

  async resolveShowtimeCinemaId(showtimeId) {
    return this.bookingsRepository.findCinemaIdForShowtime(showtimeId);
  }

  async listBookings(params) {
    const { rows, totalItems } = await this.bookingsRepository.listBookings(params);
    return {
      data: rows.map((row) => ({
        id: row.id,
        bookingCode: row.booking_code,
        status: row.status,
        paymentMethod: row.payment_method ?? null,
        refundStatus: row.refund_status,
        refundedAmount: Number(row.refunded_amount),
        seatsAmount: Number(row.seats_amount),
        combosAmount: Number(row.combos_amount),
        totalAmount: Number(row.total_amount),
        createdAt: toIsoString(row.created_at),
        paidAt: toIsoString(row.paid_at),
        cancelledAt: toIsoString(row.cancelled_at),
        contact: {
          fullName: row.contact_name,
          email: row.contact_email,
          phone: row.contact_phone,
        },
        showtime: {
          id: row.showtime_id,
          movieTitle: row.movie_title,
          cinemaId: row.cinema_id,
          cinemaName: row.cinema_name,
          auditoriumName: row.auditorium_name,
          format: row.format,
          startTime: toIsoString(row.starts_at),
        },
        seatLabels: row.seatLabels,
      })),
      meta: buildPaginationMeta(params.page, params.pageSize, totalItems),
    };
  }

  async createBooking(input, idempotencyKey, caller) {
    const owner = ownerKeyOf(caller);
    const endpoint = 'POST /api/v1/bookings';
    const requestHash = hashPayload({
      holdId: input.holdId,
      contact: input.contact,
      combos: input.combos,
      promoCode: input.promoCode ?? null,
    });

    const outcome = await this.bookingsRepository.transaction(async (trx) => {
      const now = new Date();
      const existingIdemp = await this.bookingsRepository.findIdempotencyRecord(
        { owner, endpoint, key: idempotencyKey },
        trx,
        { lock: true },
      );
      if (existingIdemp) {
        if (existingIdemp.request_hash !== requestHash) {
          throw new ApiError(
            422,
            'IDEMPOTENCY_KEY_CONFLICT',
            'Idempotency-Key was already used with a different request payload',
          );
        }
        return {
          status: existingIdemp.response_status,
          body: existingIdemp.response_body,
          replayed: true,
        };
      }

      const hold = await this.bookingsRepository.findHoldForBooking(input.holdId, trx);
      if (!hold || !isHoldOwnedByCaller(hold, caller)) {
        throw new ApiError(404, 'NOT_FOUND', 'Seat hold not found');
      }

      if (hold.existing_booking_id) {
        throw new ApiError(409, 'HOLD_ALREADY_USED', 'A booking has already been created from this hold');
      }

      if (hold.status !== 'active' || new Date(hold.expires_at).getTime() <= now.getTime()) {
        throw new ApiError(409, 'HOLD_EXPIRED', 'The seat hold has expired');
      }

      if (hold.showtime_status !== 'on_sale' || new Date(hold.showtime_starts_at).getTime() <= now.getTime()) {
        throw new ApiError(422, 'SHOWTIME_NOT_ON_SALE', 'Showtime is not open for ticket sales');
      }

      if (input.promoCode !== undefined) {
        throw new ApiError(422, 'INVALID_PROMO', 'Promotion code is unknown, expired, or ineligible', [
          {
            field: 'promoCode',
            code: 'invalid_promo',
            message: 'Select a valid promotion code or continue without one',
          },
        ]);
      }

      const heldSeats = await this.bookingsRepository.listHeldSeatRowsForBooking(hold.id, trx);
      if (heldSeats.length === 0) {
        throw new ApiError(409, 'HOLD_EXPIRED', 'The seat hold has no active seats');
      }

      const priceMap = await this.bookingsRepository.getPriceMapForFormat(hold.showtime_format, trx);
      const seatLines = heldSeats.map((s) => {
        const unitPrice = priceMap.get(s.seat_type);
        if (unitPrice === undefined) {
          throw new ApiError(422, 'SHOWTIME_NOT_ON_SALE', 'Ticket pricing is unavailable for this seat type');
        }
        return {
          showtimeSeatId: s.showtime_seat_id,
          unitPrice,
        };
      });

      const comboIds = input.combos.map((c) => c.comboId);
      const comboRows = await this.bookingsRepository.findCombosByIds(comboIds, trx);
      const comboLines = buildComboLines(input.combos, comboRows);
      const { seatsAmount, combosAmount, totalAmount } = calculateBookingTotals({
        seatLines,
        comboLines,
        expectedTotalAmount: input.expectedTotalAmount,
      });

      let bookingId;
      for (let attempt = 0; attempt < 5; attempt++) {
        const bookingCode = generateBookingCode();
        const existingCode = await trx('bookings').where({ booking_code: bookingCode }).select('id').first();
        if (existingCode) continue;

        bookingId = await this.bookingsRepository.insertBookingWithLines(
          {
            booking: {
              seat_hold_id: hold.id,
              booking_code: bookingCode,
              user_id: caller.userId ?? null,
              showtime_id: hold.showtime_id,
              contact_name: input.contact.fullName,
              contact_email: input.contact.email,
              contact_phone: input.contact.phone,
              status: 'pending_payment',
              created_at: now,
              payment_due_at: hold.expires_at,
              seats_amount: seatsAmount,
              combos_amount: combosAmount,
              total_amount: totalAmount,
              refund_status: 'none',
              refunded_amount: 0,
              updated_at: now,
            },
            seats: seatLines,
            combos: comboLines,
          },
          trx,
        );
        break;
      }

      if (!bookingId) {
        throw new ApiError(500, 'INTERNAL_ERROR', 'Unable to allocate unique booking code');
      }

      const detailRow = await this.bookingsRepository.findBookingDetailById(bookingId, trx);
      const responseBody = { data: toBookingDetailDto(detailRow) };

      await this.bookingsRepository.saveIdempotencyRecord(
        {
          owner,
          endpoint,
          key: idempotencyKey,
          requestHash,
          responseStatus: 201,
          responseBody,
          expiresAt: new Date(now.getTime() + 86_400_000),
        },
        trx,
      );

      return { status: 201, body: responseBody, replayed: false };
    });

    return outcome;
  }

  async getBookingById(bookingId, caller) {
    const row = await this.bookingsRepository.findBookingDetailById(bookingId);
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Booking not found');
    }

    const isUserOwner = Boolean(caller.userId && row.user_id === caller.userId);
    const isTokenOwner = Boolean(caller.tokenHash && hashesMatch(row.hold_token_hash, caller.tokenHash));

    if (!isUserOwner && !isTokenOwner) {
      throw new ApiError(404, 'NOT_FOUND', 'Booking not found');
    }

    if (
      !isUserOwner &&
      isTokenOwner &&
      ['confirmed', 'cancelled', 'expired'].includes(row.status) &&
      Date.now() - new Date(row.hold_created_at).getTime() > GUEST_TERMINAL_READ_WINDOW_MS
    ) {
      throw new ApiError(404, 'NOT_FOUND', 'Booking not found');
    }

    return { data: toBookingDetailDto(row) };
  }

  async initiatePayment(bookingId, { method }, idempotencyKey, caller, { demoScenario, requestId } = {}) {
    const owner = ownerKeyOf(caller);
    const endpoint = `POST /api/v1/bookings/${bookingId}/payments`;
    const requestHash = hashPayload({ bookingId, method });

    const existingIdemp = await this.bookingsRepository.findIdempotencyRecord({ owner, endpoint, key: idempotencyKey });
    if (existingIdemp) {
      if (existingIdemp.request_hash !== requestHash) {
        throw new ApiError(
          422,
          'IDEMPOTENCY_KEY_CONFLICT',
          'Idempotency-Key was already used with a different payment method',
        );
      }
      return { status: existingIdemp.response_status, body: existingIdemp.response_body };
    }

    const booking = await this.bookingsRepository.transaction(async (trx) => {
      const now = new Date();
      const row = await this.bookingsRepository.findBookingForPayment(bookingId, trx);
      if (!row || !isHoldOwnedByCaller(row, caller)) {
        throw new ApiError(404, 'NOT_FOUND', 'Booking not found');
      }

      if (row.status === 'confirmed') {
        throw new ApiError(409, 'BOOKING_ALREADY_PAID', 'Booking has already been paid and confirmed');
      }

      if (row.status !== 'pending_payment' || new Date(row.payment_due_at).getTime() <= now.getTime()) {
        throw new ApiError(409, 'HOLD_EXPIRED', 'The booking payment window has expired');
      }

      if (row.payment_id) {
        throw new ApiError(409, 'PAYMENT_IN_PROGRESS', 'A payment transaction for this booking is currently pending');
      }

      return row;
    });

    const payment = await this.paymentClient.createPayment(
      {
        bookingId: booking.id,
        method,
        totalAmount: Number(booking.total_amount),
        expiresAt: toIsoString(booking.payment_due_at),
      },
      { idempotencyKey, demoScenario, requestId },
    );

    const resolvedMethod = payment.method ?? method;
    await this.bookingsRepository.setPendingPaymentId(booking.id, payment.id, resolvedMethod);

    const responseBody = {
      data: {
        paymentId: payment.id,
        bookingId: booking.id,
        method: payment.method ?? method,
        status: payment.status ?? 'pending',
        totalAmount: Number(payment.totalAmount ?? booking.total_amount),
        expiresAt: toIsoString(payment.expiresAt ?? booking.payment_due_at),
        instructions: null,
      },
    };

    await this.bookingsRepository.saveIdempotencyRecord({
      owner,
      endpoint,
      key: idempotencyKey,
      requestHash,
      responseStatus: 202,
      responseBody,
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    return { status: 202, body: responseBody };
  }

  verifyWebhook({ timestamp, signature, rawBody }) {
    verifyWebhookSignature({ secret: this.webhookSecret, timestamp, signature, rawBody });
  }

  async handlePaymentWebhook({ payload: { requestId, ...payload } }) {
    const result = await this.bookingsRepository.transaction(async (trx) => {
      const now = new Date();
      // Lock the booking before the duplicate check so concurrent deliveries of the same eventId are serialized.
      const locked = await this.bookingsRepository.findBookingAndHoldForWebhook(payload.bookingId, trx);
      const existingEvent = await this.bookingsRepository.findPaymentEventById(payload.eventId, trx);
      if (existingEvent) {
        return {
          ack: {
            eventId: payload.eventId,
            received: true,
            duplicate: true,
            action: 'ignored_duplicate',
            processedAt: toIsoString(existingEvent.processed_at),
          },
        };
      }
      if (!locked) {
        throw new ApiError(404, 'NOT_FOUND', 'Booking not found for webhook');
      }

      await this.bookingsRepository.insertPaymentEvent(payload, trx);

      const { booking, hold } = locked;
      let action = 'ignored_duplicate';
      let postCommitRefund = null;

      if (payload.eventType === 'payment.succeeded') {
        const withinDeadline = now.getTime() <= new Date(booking.payment_due_at).getTime();
        if (booking.status === 'pending_payment' && hold.status === 'active' && withinDeadline) {
          await trx('bookings').where({ id: booking.id }).update({
            status: 'confirmed',
            payment_id: payload.paymentId,
            paid_at: now,
            updated_at: now,
          });
          await trx('seat_holds').where({ id: hold.id }).update({
            status: 'consumed',
            updated_at: now,
          });
          await trx('showtime_seats')
            .where({ showtime_id: booking.showtime_id, current_hold_id: hold.id })
            .update({
              status: 'booked',
              current_hold_id: null,
              current_booking_id: booking.id,
              updated_at: now,
            });

          const bookingSeatRows = await trx('booking_seats as bs')
            .where('bs.booking_id', booking.id)
            .select('bs.id as booking_seat_id');

          if (bookingSeatRows.length > 0) {
            await trx('tickets').insert(
              bookingSeatRows.map((bs) => ({
                booking_seat_id: bs.booking_seat_id,
                qr_token: `tk_${randomBytes(18).toString('base64url')}`,
                status: 'issued',
                issued_at: now,
              })),
            );
          }

          await trx('email_deliveries').insert({ booking_id: booking.id }).onConflict('booking_id').ignore();

          action = 'booking_confirmed';
        } else if (booking.status !== 'confirmed' && booking.status !== 'cancelled') {
          // Late payment.succeeded after deadline -> expire & trigger auto-refund (no tickets!)
          await trx('bookings').where({ id: booking.id }).update({
            status: 'expired',
            payment_id: null,
            paid_at: null,
            refund_status: 'pending',
            updated_at: now,
          });
          if (hold.status === 'active') {
            await trx('seat_holds').where({ id: hold.id }).update({
              status: 'expired',
              updated_at: now,
            });
          }
          await trx('showtime_seats')
            .where({ showtime_id: booking.showtime_id, current_hold_id: hold.id, status: 'held' })
            .update({
              status: 'available',
              current_hold_id: null,
              updated_at: now,
            });

          postCommitRefund = {
            paymentId: payload.paymentId,
            bookingId: booking.id,
            totalAmount: Number(booking.total_amount),
            reason: 'payment_expired',
          };
          action = 'expired_and_refund_triggered';
        }
      } else if (payload.eventType === 'payment.failed') {
        if (booking.status === 'pending_payment') {
          await trx('bookings').where({ id: booking.id }).update({
            payment_id: null,
            updated_at: now,
          });
        }
        action = 'payment_failed_recorded';
      } else if (payload.eventType === 'payment.expired') {
        if (booking.status === 'pending_payment') {
          await trx('bookings').where({ id: booking.id }).update({
            status: 'expired',
            payment_id: null,
            updated_at: now,
          });
        }
        if (hold.status === 'active') {
          await trx('seat_holds').where({ id: hold.id }).update({
            status: 'expired',
            updated_at: now,
          });
        }
        await trx('showtime_seats')
          .where({ showtime_id: booking.showtime_id, current_hold_id: hold.id, status: 'held' })
          .update({
            status: 'available',
            current_hold_id: null,
            updated_at: now,
          });
        action = 'booking_expired';
      } else if (payload.eventType === 'refund.succeeded') {
        await trx('bookings').where({ id: booking.id }).update({
          refund_status: 'succeeded',
          refunded_amount: booking.total_amount,
          updated_at: now,
        });
        action = 'refund_succeeded_recorded';
      } else if (payload.eventType === 'refund.failed') {
        await trx('bookings').where({ id: booking.id }).update({
          refund_status: 'failed',
          updated_at: now,
        });
        action = 'refund_failed_recorded';
      }

      return {
        ack: {
          eventId: payload.eventId,
          received: true,
          duplicate: false,
          action,
          processedAt: toIsoString(now),
        },
        postCommitRefund,
      };
    });

    if (result.postCommitRefund && this.paymentClient) {
      try {
        await this.paymentClient.createRefund(result.postCommitRefund, { idempotencyKey: randomUUID(), requestId });
      } catch (error) {
        if (this.logger) {
          this.logger.warn(
            { err: error, requestId, bookingId: result.postCommitRefund.bookingId },
            'Late-payment auto-refund request failed',
          );
        }
      }
    }

    return { data: result.ack };
  }

  async lookupBooking({ bookingCode, email }) {
    const row = await this.bookingsRepository.findBookingForLookup({ bookingCode, email });
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Booking not found');
    }

    const canCancel = isBookingCancellable({
      bookingStatus: row.status,
      showtimeStatus: row.showtime_status,
      showtimeStartsAt: row.starts_at,
      tickets: row.tickets,
    });

    return {
      data: {
        bookingCode: row.booking_code,
        status: row.status,
        showtime: {
          movieTitle: row.movie_title,
          moviePosterUrl: row.movie_poster_url ?? null,
          cinemaName: row.cinema_name,
          auditoriumName: row.auditorium_name,
          format: row.format,
          startTime: toIsoString(row.starts_at),
        },
        seats: (row.seats ?? []).map((s) => ({
          label: `${s.row_label}${s.seat_number}`,
          type: s.seat_type,
          capacity: Number(s.capacity),
        })),
        combos: (row.combos ?? []).map((c) => ({
          name: c.name,
          quantity: Number(c.quantity),
          unitAmount: Number(c.unit_price),
          lineAmount: Number(c.unit_price) * Number(c.quantity),
        })),
        totalAmount: Number(row.total_amount),
        contact: {
          fullName: maskName(row.contact_name),
          email: maskEmail(row.contact_email),
          phone: maskPhone(row.contact_phone),
        },
        refundStatus: row.refund_status,
        refundedAmount: Number(row.refunded_amount),
        tickets: (row.tickets ?? []).map((t) => ({
          seatLabel: `${t.row_label}${t.seat_number}`,
          status: t.status,
        })),
        canCancel,
        paidAt: toIsoString(row.paid_at),
        cancelledAt: toIsoString(row.cancelled_at),
      },
    };
  }

  async cancelGuestBooking({ bookingCode, email }, idempotencyKey, { requestId } = {}) {
    return this.#cancelBooking({
      owner: `guest:${bookingCode}:${email}`,
      endpoint: 'POST /api/v1/bookings/cancellation',
      requestPayload: { bookingCode, email },
      lookup: { bookingCode, email },
      idempotencyKey,
      requestId,
    });
  }

  async cancelCustomerBooking(bookingId, userId, idempotencyKey, { requestId } = {}) {
    return this.#cancelBooking({
      owner: `user:${userId}`,
      endpoint: `POST /api/v1/bookings/${bookingId}/cancellation`,
      requestPayload: { bookingId },
      lookup: { bookingId, userId },
      idempotencyKey,
      requestId,
    });
  }

  async #cancelBooking({ owner, endpoint, requestPayload, lookup, idempotencyKey, requestId }) {
    const requestHash = hashPayload(requestPayload);

    return this.bookingsRepository.transaction(async (trx) => {
      const now = new Date();
      const existingIdemp = await this.bookingsRepository.findIdempotencyRecord(
        { owner, endpoint, key: idempotencyKey },
        trx,
        { lock: true },
      );
      if (existingIdemp) {
        if (existingIdemp.request_hash !== requestHash) {
          throw new ApiError(
            422,
            'IDEMPOTENCY_KEY_CONFLICT',
            'Idempotency-Key was already used with a different cancellation payload',
          );
        }
        return { status: existingIdemp.response_status, body: existingIdemp.response_body };
      }

      const booking = await this.bookingsRepository.findBookingForCancellation(lookup, trx);
      if (!booking || (lookup.userId && booking.user_id !== lookup.userId)) {
        throw new ApiError(404, 'NOT_FOUND', 'Booking not found');
      }

      if (booking.status !== 'confirmed') {
        throw new ApiError(422, 'CANCELLATION_NOT_ALLOWED', 'Only confirmed bookings can be cancelled');
      }
      if (booking.showtime_status !== 'on_sale') {
        throw new ApiError(422, 'CANCELLATION_NOT_ALLOWED', 'Showtime is no longer open for cancellation');
      }
      if (booking.tickets.some((t) => t.status === 'used')) {
        throw new ApiError(
          422,
          'CANCELLATION_NOT_ALLOWED',
          'Booking cannot be cancelled because a ticket has already been used',
        );
      }
      const cutoffMs = new Date(booking.showtime_starts_at).getTime() - CANCELLATION_CUTOFF_MINUTES * 60_000;
      if (now.getTime() > cutoffMs) {
        throw new ApiError(
          422,
          'CANCELLATION_NOT_ALLOWED',
          'Booking cannot be cancelled within 120 minutes of showtime start',
        );
      }

      const ticketIds = booking.tickets.map((t) => t.id);
      if (ticketIds.length > 0) {
        await trx('tickets').whereIn('id', ticketIds).update({ status: 'cancelled' });
      }

      await trx('showtime_seats')
        .where({ showtime_id: booking.showtime_id, current_booking_id: booking.id })
        .update({
          status: 'available',
          current_booking_id: null,
          updated_at: now,
        });

      let refundStatus = 'pending';
      if (booking.payment_id && this.paymentClient) {
        const refund = await this.paymentClient.createRefund(
          {
            paymentId: booking.payment_id,
            bookingId: booking.id,
            totalAmount: Number(booking.total_amount),
            reason: 'booking_cancelled',
          },
          { idempotencyKey, requestId },
        );
        if (refund?.status === 'succeeded') {
          refundStatus = 'succeeded';
        }
      }

      const refundedAmount = refundStatus === 'succeeded' ? Number(booking.total_amount) : 0;

      await trx('bookings').where({ id: booking.id }).update({
        status: 'cancelled',
        cancelled_at: now,
        refund_status: refundStatus,
        refunded_amount: refundedAmount,
        updated_at: now,
      });

      const responseBody = {
        data: {
          bookingCode: booking.booking_code,
          status: 'cancelled',
          cancelledAt: toIsoString(now),
          refundStatus,
          refundedAmount,
          totalAmount: Number(booking.total_amount),
        },
      };

      await this.bookingsRepository.saveIdempotencyRecord(
        {
          owner,
          endpoint,
          key: idempotencyKey,
          requestHash,
          responseStatus: 200,
          responseBody,
          expiresAt: new Date(now.getTime() + 86_400_000),
        },
        trx,
      );

      return { status: 200, body: responseBody };
    });
  }
}
