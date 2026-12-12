import { randomBytes } from 'node:crypto';
import { escapeLikePattern } from '../utils/query.js';

const BOOKING_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateBookingCode() {
  const bytes = randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += BOOKING_CODE_ALPHABET[bytes[i] % BOOKING_CODE_ALPHABET.length];
  }
  return code;
}

export class BookingsRepository {
  constructor(db) {
    this.db = db;
  }

  transaction(callback) {
    return this.db.transaction(callback);
  }

  async findIdempotencyRecord({ owner, endpoint, key }, conn = this.db, { lock = false } = {}) {
    const qb = conn('idempotency_keys')
      .where({ owner, endpoint, key })
      .andWhere('expires_at', '>', conn.fn.now());
    if (lock) qb.forUpdate();
    return (await qb.first()) ?? null;
  }

  async saveIdempotencyRecord({ owner, endpoint, key, requestHash, responseStatus, responseBody, expiresAt }, conn = this.db) {
    await conn('idempotency_keys')
      .insert({
        owner,
        endpoint,
        key,
        request_hash: requestHash,
        response_status: responseStatus,
        response_body: JSON.stringify(responseBody),
        expires_at: expiresAt,
      })
      .onConflict(['owner', 'endpoint', 'key'])
      .merge({
        request_hash: requestHash,
        response_status: responseStatus,
        response_body: JSON.stringify(responseBody),
        expires_at: expiresAt,
      });
  }

  async findHoldForBooking(holdId, conn) {
    return (
      (await conn('seat_holds as sh')
        .join('showtimes as st', 'st.id', 'sh.showtime_id')
        .leftJoin('bookings as b', 'b.seat_hold_id', 'sh.id')
        .where('sh.id', holdId)
        .select(
          'sh.id',
          'sh.showtime_id',
          'sh.user_id',
          'sh.hold_token_hash',
          'sh.status',
          'sh.expires_at',
          'st.format as showtime_format',
          'st.starts_at as showtime_starts_at',
          'st.status as showtime_status',
          'b.id as existing_booking_id',
        )
        .forUpdate('sh')
        .first()) ?? null
    );
  }

  async listHeldSeatRowsForBooking(holdId, conn) {
    return conn('showtime_seats as ss')
      .join('seats as s', 's.id', 'ss.seat_id')
      .where('ss.current_hold_id', holdId)
      .select('ss.id as showtime_seat_id', 's.id as seat_id', 's.row_label', 's.seat_number', 's.seat_type', 's.capacity')
      .orderBy('s.row_position', 'asc')
      .orderBy('s.column_position', 'asc');
  }

  async getPriceMapForFormat(format, conn = this.db) {
    const rows = await conn('ticket_prices').where({ format, is_active: true }).select('seat_type', 'amount');
    return new Map(rows.map((r) => [r.seat_type, Number(r.amount)]));
  }

  async findCombosByIds(comboIds, conn) {
    if (comboIds.length === 0) return [];
    return conn('combos').whereIn('id', comboIds).select('id', 'name', 'price', 'is_active');
  }

  async insertBookingWithLines({ booking, seats, combos }, conn) {
    const [inserted] = await conn('bookings').insert(booking).returning(['id']);

    if (seats.length > 0) {
      await conn('booking_seats').insert(
        seats.map((s) => ({
          booking_id: inserted.id,
          showtime_seat_id: s.showtimeSeatId,
          unit_price: s.unitPrice,
        })),
      );
    }

    if (combos.length > 0) {
      await conn('booking_combos').insert(
        combos.map((c) => ({
          booking_id: inserted.id,
          combo_id: c.comboId,
          quantity: c.quantity,
          unit_price: c.unitPrice,
        })),
      );
    }

    return inserted.id;
  }

  async findBookingDetailById(bookingId, conn = this.db) {
    const row = await conn('bookings as b')
      .join('seat_holds as sh', 'sh.id', 'b.seat_hold_id')
      .join('showtimes as st', 'st.id', 'b.showtime_id')
      .join('movies as m', 'm.id', 'st.movie_id')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .join('cinemas as c', 'c.id', 'a.cinema_id')
      .where('b.id', bookingId)
      .select(
        'b.id',
        'b.seat_hold_id',
        'b.booking_code',
        'b.user_id',
        'b.showtime_id',
        'b.contact_name',
        'b.contact_email',
        'b.contact_phone',
        'b.status',
        'b.created_at',
        'b.payment_due_at',
        'b.payment_id',
        'b.payment_method',
        'b.paid_at',
        'b.cancelled_at',
        'b.seats_amount',
        'b.combos_amount',
        'b.total_amount',
        'b.refund_status',
        'b.refunded_amount',
        'sh.hold_token_hash',
        'sh.created_at as hold_created_at',
        'st.format',
        'st.starts_at',
        'm.title as movie_title',
        'm.poster_url as movie_poster_url',
        'c.name as cinema_name',
        'a.name as auditorium_name',
      )
      .first();

    if (!row) return null;

    const [seats, combos, tickets, paymentEvents] = await Promise.all([
      conn('booking_seats as bs')
        .join('showtime_seats as ss', 'ss.id', 'bs.showtime_seat_id')
        .join('seats as s', 's.id', 'ss.seat_id')
        .where('bs.booking_id', bookingId)
        .select('s.id', 's.row_label', 's.seat_number', 's.seat_type', 's.capacity', 'bs.unit_price')
        .orderBy('s.row_position', 'asc')
        .orderBy('s.column_position', 'asc'),
      conn('booking_combos as bc')
        .join('combos as cb', 'cb.id', 'bc.combo_id')
        .where('bc.booking_id', bookingId)
        .select('cb.id as combo_id', 'cb.name', 'bc.quantity', 'bc.unit_price')
        .orderBy('cb.name', 'asc'),
      conn('tickets as t')
        .join('booking_seats as bs', 'bs.id', 't.booking_seat_id')
        .join('showtime_seats as ss', 'ss.id', 'bs.showtime_seat_id')
        .join('seats as s', 's.id', 'ss.seat_id')
        .where('bs.booking_id', bookingId)
        .select('t.id', 't.qr_token', 't.status', 't.issued_at', 't.checked_in_at', 's.row_label', 's.seat_number')
        .orderBy('s.row_position', 'asc')
        .orderBy('s.column_position', 'asc'),
      conn('payment_events')
        .where({ booking_id: bookingId })
        .whereIn('event_type', ['payment.succeeded', 'payment.failed', 'payment.expired'])
        .orderBy('occurred_at', 'desc')
        .orderBy('processed_at', 'desc')
        .first(),
    ]);

    return {
      ...row,
      seats,
      combos,
      tickets,
      latestPaymentEvent: paymentEvents ?? null,
    };
  }

  async findBookingForPayment(bookingId, conn) {
    return (
      (await conn('bookings as b')
        .join('seat_holds as sh', 'sh.id', 'b.seat_hold_id')
        .where('b.id', bookingId)
        .select(
          'b.id',
          'b.user_id',
          'b.status',
          'b.payment_due_at',
          'b.payment_id',
          'b.total_amount',
          'sh.hold_token_hash',
        )
        .forUpdate('b')
        .first()) ?? null
    );
  }

  async setPendingPaymentId(bookingId, paymentId, paymentMethod = null, conn = this.db) {
    const patch = {
      payment_id: paymentId,
      updated_at: conn.fn.now(),
    };
    if (paymentMethod) {
      patch.payment_method = paymentMethod;
    }
    await conn('bookings').where({ id: bookingId }).update(patch);
  }

  async findCinemaIdForShowtime(showtimeId) {
    const row = await this.db('showtimes as st')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .where('st.id', showtimeId)
      .select('a.cinema_id')
      .first();
    return row?.cinema_id ?? null;
  }

  async listBookings({ cinemaId, showtimeId, status, q, offset, pageSize }) {
    const baseQuery = this.db('bookings as b')
      .join('showtimes as st', 'st.id', 'b.showtime_id')
      .join('movies as m', 'm.id', 'st.movie_id')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .join('cinemas as c', 'c.id', 'a.cinema_id');

    if (cinemaId) {
      baseQuery.where('a.cinema_id', cinemaId);
    }
    if (showtimeId) {
      baseQuery.where('b.showtime_id', showtimeId);
    }
    if (status) {
      baseQuery.where('b.status', status);
    }
    if (q) {
      const pattern = `%${escapeLikePattern(q)}%`;
      baseQuery.where((qb) => {
        qb.whereRaw("b.booking_code ILIKE ? ESCAPE '\\'", [pattern]).orWhereRaw(
          "b.contact_email ILIKE ? ESCAPE '\\'",
          [pattern],
        );
      });
    }

    const [{ count }] = await baseQuery.clone().count({ count: '*' });
    const rows = await baseQuery
      .clone()
      .select(
        'b.id',
        'b.booking_code',
        'b.status',
        'b.payment_method',
        'b.refund_status',
        'b.refunded_amount',
        'b.seats_amount',
        'b.combos_amount',
        'b.total_amount',
        'b.contact_name',
        'b.contact_email',
        'b.contact_phone',
        'b.created_at',
        'b.paid_at',
        'b.cancelled_at',
        'st.id as showtime_id',
        'st.format',
        'st.starts_at',
        'm.title as movie_title',
        'c.id as cinema_id',
        'c.name as cinema_name',
        'a.name as auditorium_name',
      )
      .orderBy('b.created_at', 'desc')
      .orderBy('b.id', 'desc')
      .limit(pageSize)
      .offset(offset);

    const seatLabelsByBooking = new Map(rows.map((r) => [r.id, []]));
    if (rows.length > 0) {
      const seats = await this.db('booking_seats as bs')
        .join('showtime_seats as ss', 'ss.id', 'bs.showtime_seat_id')
        .join('seats as s', 's.id', 'ss.seat_id')
        .whereIn('bs.booking_id', [...seatLabelsByBooking.keys()])
        .orderBy(['s.row_position', 's.column_position', 's.id'])
        .select('bs.booking_id', 's.row_label', 's.seat_number');
      for (const seat of seats) {
        seatLabelsByBooking.get(seat.booking_id).push(`${seat.row_label}${seat.seat_number}`);
      }
    }

    return {
      rows: rows.map((row) => ({ ...row, seatLabels: seatLabelsByBooking.get(row.id) ?? [] })),
      totalItems: Number(count),
    };
  }

  async findPaymentEventById(eventId, conn) {
    return (await conn('payment_events').where({ event_id: eventId }).first()) ?? null;
  }

  async insertPaymentEvent(event, conn) {
    await conn('payment_events').insert({
      event_id: event.eventId,
      booking_id: event.bookingId,
      payment_id: event.paymentId,
      refund_id: event.refundId,
      event_type: event.eventType,
      amount: event.totalAmount,
      occurred_at: event.occurredAt,
    });
  }

  async findBookingAndHoldForWebhook(bookingId, conn) {
    const booking = await conn('bookings').where({ id: bookingId }).forUpdate().first();
    if (!booking) return null;
    const hold = await conn('seat_holds').where({ id: booking.seat_hold_id }).forUpdate().first();
    return { booking, hold };
  }

  async findBookingForLookup({ bookingCode, email }, conn = this.db) {
    const row = await conn('bookings as b')
      .join('showtimes as st', 'st.id', 'b.showtime_id')
      .join('movies as m', 'm.id', 'st.movie_id')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .join('cinemas as c', 'c.id', 'a.cinema_id')
      .where('b.booking_code', bookingCode)
      .whereRaw('lower(b.contact_email) = lower(?)', [email])
      .whereIn('b.status', ['confirmed', 'cancelled'])
      .select(
        'b.id',
        'b.booking_code',
        'b.status',
        'b.contact_name',
        'b.contact_email',
        'b.contact_phone',
        'b.total_amount',
        'b.refund_status',
        'b.refunded_amount',
        'b.paid_at',
        'b.cancelled_at',
        'st.format',
        'st.starts_at',
        'st.status as showtime_status',
        'm.title as movie_title',
        'm.poster_url as movie_poster_url',
        'c.name as cinema_name',
        'a.name as auditorium_name',
      )
      .first();

    if (!row) return null;

    const [seats, combos, tickets] = await Promise.all([
      conn('booking_seats as bs')
        .join('showtime_seats as ss', 'ss.id', 'bs.showtime_seat_id')
        .join('seats as s', 's.id', 'ss.seat_id')
        .where('bs.booking_id', row.id)
        .select('s.row_label', 's.seat_number', 's.seat_type', 's.capacity')
        .orderBy('s.row_position', 'asc')
        .orderBy('s.column_position', 'asc'),
      conn('booking_combos as bc')
        .join('combos as cb', 'cb.id', 'bc.combo_id')
        .where('bc.booking_id', row.id)
        .select('cb.name', 'bc.quantity', 'bc.unit_price')
        .orderBy('cb.name', 'asc'),
      conn('tickets as t')
        .join('booking_seats as bs', 'bs.id', 't.booking_seat_id')
        .join('showtime_seats as ss', 'ss.id', 'bs.showtime_seat_id')
        .join('seats as s', 's.id', 'ss.seat_id')
        .where('bs.booking_id', row.id)
        .select('t.status', 's.row_label', 's.seat_number')
        .orderBy('s.row_position', 'asc')
        .orderBy('s.column_position', 'asc'),
    ]);

    return {
      ...row,
      seats,
      combos,
      tickets,
    };
  }

  async findBookingForCancellation({ bookingId, bookingCode, email }, conn) {
    const qb = conn('bookings as b')
      .join('showtimes as st', 'st.id', 'b.showtime_id')
      .select(
        'b.id',
        'b.booking_code',
        'b.user_id',
        'b.showtime_id',
        'b.status',
        'b.payment_id',
        'b.total_amount',
        'st.status as showtime_status',
        'st.starts_at as showtime_starts_at',
      )
      .forUpdate('b');

    if (bookingId) {
      qb.where('b.id', bookingId);
    } else {
      qb.where('b.booking_code', bookingCode).whereRaw('lower(b.contact_email) = lower(?)', [email]);
    }

    const row = await qb.first();
    if (!row) return null;

    const tickets = await conn('tickets as t')
      .join('booking_seats as bs', 'bs.id', 't.booking_seat_id')
      .where('bs.booking_id', row.id)
      .select('t.id', 't.status');

    return { ...row, tickets };
  }
}
