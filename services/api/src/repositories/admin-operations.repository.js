import { maskPhone } from '../services/bookings.service.js';

function bookedSeats(db) {
  return db('bookings as b')
    .join('booking_seats as bs', 'bs.booking_id', 'b.id')
    .join('tickets as t', 't.booking_seat_id', 'bs.id')
    .join('showtime_seats as ss', 'ss.id', 'bs.showtime_seat_id')
    .join('seats as s', 's.id', 'ss.seat_id')
    .where('b.status', 'confirmed')
    .whereIn('t.status', ['issued', 'used']);
}

export class AdminOperationsRepository {
  constructor(db) {
    this.db = db;
  }

  async audience(showtimeId, cinemaId) {
    const query = bookedSeats(this.db)
      .join('showtimes as st', 'st.id', 'b.showtime_id')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .where('b.showtime_id', showtimeId);
    if (cinemaId) query.where('a.cinema_id', cinemaId);
    const seats = await query.select(
      't.id', 's.row_label', 's.seat_number', 's.seat_type', 'b.booking_code',
      'b.contact_name', 'b.contact_phone', 't.status', 't.checked_in_at',
    ).orderBy(['s.row_position', 's.column_position', 't.id']);

    return seats.map((row) => ({
      ticketId: row.id,
      seatCode: `${row.row_label}${row.seat_number}`,
      seatType: row.seat_type,
      bookingCode: row.booking_code,
      customerName: row.contact_name,
      maskedPhone: maskPhone(row.contact_phone),
      checkInStatus: row.status,
      checkedInAt: row.checked_in_at?.toISOString() ?? null,
    }));
  }

  revenueRows({ start, end, cinemaId, movieId }) {
    const db = this.db;
    const showtimes = db('showtimes as st')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .select('st.id', 'st.movie_id', 'a.cinema_id', 'a.name as room_name', 'st.starts_at');
    if (start) showtimes.where('st.starts_at', '>=', start);
    if (end) showtimes.where('st.starts_at', '<', end);
    if (cinemaId) showtimes.where('a.cinema_id', cinemaId);
    if (movieId) showtimes.where('st.movie_id', movieId);

    const revenue = db('bookings as b').join('filtered_showtimes as st', 'st.id', 'b.showtime_id')
      .whereNotNull('b.paid_at')
      .whereIn('b.status', ['confirmed', 'cancelled'])
      .groupBy('b.showtime_id')
      .select('b.showtime_id', db.raw(
        "sum(b.total_amount - case when b.refund_status = 'succeeded' then b.refunded_amount else 0 end) as revenue_amount",
      ));
    const sold = bookedSeats(db).join('filtered_showtimes as st', 'st.id', 'b.showtime_id')
      .groupBy('b.showtime_id').select('b.showtime_id')
      .count({ tickets_sold: 't.id' }).sum({ occupied_capacity: 's.capacity' });
    const capacity = db('showtime_seats as ss')
      .join('filtered_showtimes as st', 'st.id', 'ss.showtime_id')
      .join('seats as s', 's.id', 'ss.seat_id')
      .where('s.is_active', true)
      .groupBy('ss.showtime_id').select('ss.showtime_id').sum({ capacity: 's.capacity' });

    return db.with('filtered_showtimes', showtimes).with('revenue', revenue)
      .with('sold', sold).with('capacity', capacity)
      .from('filtered_showtimes as st')
      .join('movies as m', 'm.id', 'st.movie_id').join('cinemas as c', 'c.id', 'st.cinema_id')
      .leftJoin('revenue as r', 'r.showtime_id', 'st.id')
      .leftJoin('sold as sold', 'sold.showtime_id', 'st.id')
      .leftJoin('capacity as cap', 'cap.showtime_id', 'st.id')
      .select('st.*', 'm.title as movie_title', 'c.name as cinema_name', 'r.revenue_amount', 'sold.tickets_sold',
        'sold.occupied_capacity', 'cap.capacity',
        db.raw("to_char(st.starts_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as local_date"))
      .orderBy(['st.starts_at', 'st.id']);
  }
}
