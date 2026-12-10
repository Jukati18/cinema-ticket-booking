const MAX_ATTEMPTS = 4;
const LEASE_MS = 30_000;

export class EmailDeliveryRepository {
  constructor(db) {
    this.db = db;
  }

  claim(now) {
    return this.db.transaction(async (trx) => {
      await trx('email_deliveries').where({ status: 'processing', attempts: MAX_ATTEMPTS })
        .where('lease_expires_at', '<=', now)
        .update({ status: 'failed', lease_expires_at: null, last_error: 'LEASE_EXPIRED' });

      const delivery = await trx('email_deliveries').where('attempts', '<', MAX_ATTEMPTS)
        .andWhere((due) => due
          .where((pending) => pending.where({ status: 'pending' }).where('next_attempt_at', '<=', now))
          .orWhere((processing) => processing.where({ status: 'processing' }).where('lease_expires_at', '<=', now)))
        .orderByRaw('coalesce(next_attempt_at, lease_expires_at)')
        .orderBy('booking_id')
        .forUpdate().skipLocked().first();
      if (!delivery) return null;

      const attempts = delivery.attempts + 1;
      await trx('email_deliveries').where({ booking_id: delivery.booking_id }).update({
        status: 'processing', attempts, next_attempt_at: null,
        lease_expires_at: new Date(now.getTime() + LEASE_MS),
      });
      return { bookingId: delivery.booking_id, attempts };
    });
  }

  async getBookingConfirmation(bookingId) {
    const booking = await this.db('bookings as b')
      .join('showtimes as st', 'st.id', 'b.showtime_id')
      .join('movies as m', 'm.id', 'st.movie_id')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .join('cinemas as c', 'c.id', 'a.cinema_id')
      .where({ 'b.id': bookingId, 'b.status': 'confirmed' })
      .first('b.contact_email', 'b.contact_name', 'b.booking_code',
        'm.title as movie_title', 'c.name as cinema_name', 'a.name as auditorium_name', 'st.format', 'st.starts_at');
    if (!booking) return null;

    const seats = await this.db('booking_seats as bs')
      .join('showtime_seats as ss', 'ss.id', 'bs.showtime_seat_id')
      .join('seats as s', 's.id', 'ss.seat_id')
      .leftJoin('tickets as t', 't.booking_seat_id', 'bs.id')
      .where('bs.booking_id', bookingId)
      .select('s.row_label', 's.seat_number', 't.qr_token', 't.status')
      .orderBy(['s.row_position', 's.column_position']);
    if (!seats.length || seats.some((seat) => !seat.qr_token || !['issued', 'used'].includes(seat.status))) return null;

    const tickets = seats.map((seat) => ({ seatLabel: `${seat.row_label}${seat.seat_number}`, qrToken: seat.qr_token }));
    return {
      recipient: { email: booking.contact_email, fullName: booking.contact_name },
      bookingCode: booking.booking_code,
      showtime: {
        movieTitle: booking.movie_title, cinemaName: booking.cinema_name, auditoriumName: booking.auditorium_name,
        format: booking.format, startTime: booking.starts_at.toISOString(),
      },
      seatLabels: tickets.map(({ seatLabel }) => seatLabel),
      tickets,
    };
  }

  finish({ bookingId, attempts }, changes) {
    // A worker recovering an expired lease owns a newer attempt. Ignore any stale completion.
    return this.db('email_deliveries').where({ booking_id: bookingId, attempts, status: 'processing' })
      .update({ ...changes, lease_expires_at: null });
  }
}
