function ticketDetails(db) {
  return db('tickets as t')
    .join('booking_seats as bs', 'bs.id', 't.booking_seat_id')
    .join('bookings as b', 'b.id', 'bs.booking_id')
    .join('showtimes as st', 'st.id', 'b.showtime_id')
    .join('auditoriums as a', 'a.id', 'st.auditorium_id');
}

export class CheckInRepository {
  constructor(db) {
    this.db = db;
  }

  findTicketScope(qrToken) {
    return ticketDetails(this.db)
      .where('t.qr_token', qrToken)
      .first({ ticketId: 't.id', bookingId: 'b.id', cinemaId: 'a.cinema_id' });
  }

  withLockedTicket({ bookingId, ticketId, qrToken }, review) {
    return this.db.transaction(async (trx) => {
      // Match booking cancellation's lock order and re-read the state after waiting.
      const booking = await trx('bookings').where({ id: bookingId }).first('status', 'booking_code').forUpdate();
      if (!booking) return null;

      const ticket = await ticketDetails(trx)
        .join('showtime_seats as ss', 'ss.id', 'bs.showtime_seat_id')
        .join('seats as s', 's.id', 'ss.seat_id')
        .where({ 'b.id': bookingId, 't.id': ticketId, 't.qr_token': qrToken })
        .first({
          ticketId: 't.id',
          status: 't.status',
          cinemaId: 'a.cinema_id',
          startsAt: 'st.starts_at',
          endsAt: 'st.ends_at',
          rowLabel: 's.row_label',
          seatNumber: 's.seat_number',
        })
        .forUpdate('t');
      if (!ticket) return null;

      return review(ticket, booking, (actorId, checkedInAt) =>
        trx('tickets')
          .where({ id: ticketId, status: 'issued' })
          .update({ status: 'used', checked_in_at: checkedInAt, checked_in_by: actorId }),
      );
    });
  }
}
