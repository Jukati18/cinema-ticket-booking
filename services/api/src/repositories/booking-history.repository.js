export class BookingHistoryRepository {
  constructor(db) {
    this.db = db;
  }

  async listForCustomer(userId, { offset, pageSize }) {
    const owned = this.db('bookings as b').where('b.user_id', userId);
    const [counts, bookings] = await Promise.all([
      owned.clone().count({ total: '*' }),
      owned.clone()
        .join('showtimes as st', 'st.id', 'b.showtime_id')
        .join('movies as m', 'm.id', 'st.movie_id')
        .join('auditoriums as a', 'a.id', 'st.auditorium_id')
        .join('cinemas as c', 'c.id', 'a.cinema_id')
        .select({
          id: 'b.id', bookingCode: 'b.booking_code', status: 'b.status', createdAt: 'b.created_at',
          movieTitle: 'm.title', cinemaName: 'c.name', auditoriumName: 'a.name',
          startTime: 'st.starts_at', totalAmount: 'b.total_amount',
        })
        .orderBy([{ column: 'b.created_at', order: 'desc' }, { column: 'b.id', order: 'desc' }])
        .offset(offset)
        .limit(pageSize),
    ]);

    const seatLabels = new Map(bookings.map(({ id }) => [id, []]));
    if (bookings.length > 0) {
      const seats = await this.db('booking_seats as bs')
        .join('showtime_seats as ss', 'ss.id', 'bs.showtime_seat_id')
        .join('seats as s', 's.id', 'ss.seat_id')
        .whereIn('bs.booking_id', [...seatLabels.keys()])
        .orderBy(['s.row_position', 's.column_position', 's.id'])
        .select('bs.booking_id', 's.row_label', 's.seat_number');
      for (const seat of seats) {
        seatLabels.get(seat.booking_id).push(`${seat.row_label}${seat.seat_number}`);
      }
    }

    return {
      bookings: bookings.map((booking) => ({ ...booking, seatLabels: seatLabels.get(booking.id) })),
      totalItems: Number(counts[0].total),
    };
  }
}
