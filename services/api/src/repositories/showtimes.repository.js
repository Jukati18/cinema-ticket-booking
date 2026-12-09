const AVAILABLE_SEATS_SUBQUERY = `(
  SELECT COUNT(*)::int
  FROM showtime_seats ss
  JOIN seats s ON s.id = ss.seat_id
  LEFT JOIN seat_holds sh ON sh.id = ss.current_hold_id
  WHERE ss.showtime_id = st.id
    AND s.is_active = true
    AND (
      ss.status = 'available'
      OR (ss.status = 'held' AND (sh.id IS NULL OR sh.status <> 'active' OR sh.expires_at <= now()))
    )
)`;

const TOTAL_SEATS_SUBQUERY = `(
  SELECT COUNT(*)::int
  FROM showtime_seats ss
  JOIN seats s ON s.id = ss.seat_id
  WHERE ss.showtime_id = st.id
    AND s.is_active = true
)`;

const PRICE_FROM_SUBQUERY = `COALESCE((
  SELECT MIN(tp.amount)
  FROM ticket_prices tp
  WHERE tp.format = st.format
    AND tp.is_active = true
), 0)`;

export class ShowtimesRepository {
  constructor(db) {
    this.db = db;
  }

  async listPublicShowtimes({ movieId, cinemaId, dateRange, formats, timeSlot, status, sort, offset, pageSize }) {
    const baseQuery = this.db('showtimes as st')
      .join('movies as m', 'm.id', 'st.movie_id')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .join('cinemas as c', 'c.id', 'a.cinema_id')
      .where({
        'm.status': 'active',
        'a.is_active': true,
        'c.is_active': true,
        'st.status': status,
      });

    if (status === 'on_sale') {
      baseQuery.andWhere('st.starts_at', '>', this.db.fn.now());
    }

    if (movieId) {
      baseQuery.andWhere('st.movie_id', movieId);
    }

    if (cinemaId) {
      baseQuery.andWhere('c.id', cinemaId);
    }

    if (dateRange) {
      baseQuery.andWhere('st.starts_at', '>=', dateRange.startUtc).andWhere('st.starts_at', '<', dateRange.endUtc);
    }

    if (formats && formats.length > 0) {
      baseQuery.whereIn('st.format', formats);
    }

    if (timeSlot) {
      this.#applyTimeSlotFilter(baseQuery, timeSlot);
    }

    const [{ count }] = await baseQuery.clone().count({ count: '*' });

    const dataQuery = baseQuery.clone().select(
      'st.id',
      'st.format',
      'st.starts_at',
      'st.ends_at',
      'st.status',
      'm.id as movie_id',
      'm.title as movie_title',
      'm.poster_url as movie_poster_url',
      'm.duration_minutes as movie_duration_minutes',
      'm.age_classification as movie_age_classification',
      'c.id as cinema_id',
      'c.name as cinema_name',
      'a.id as auditorium_id',
      'a.name as auditorium_name',
      this.db.raw(`${PRICE_FROM_SUBQUERY} AS price_from_amount`),
      this.db.raw(`${AVAILABLE_SEATS_SUBQUERY} AS available_seats`),
    );

    for (const item of sort) {
      dataQuery.orderBy(item.column, item.direction);
    }
    if (!sort.some((s) => s.field === 'startTime')) {
      dataQuery.orderBy('st.starts_at', 'asc');
    }
    dataQuery.orderBy('st.id', 'asc');

    const rows = await dataQuery.limit(pageSize).offset(offset);
    return {
      rows,
      totalItems: Number(count),
    };
  }

  async findShowtimeById(showtimeId, { publicOnly = true } = {}) {
    const qb = this.db('showtimes as st')
      .join('movies as m', 'm.id', 'st.movie_id')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .join('cinemas as c', 'c.id', 'a.cinema_id')
      .where('st.id', showtimeId)
      .select(
        'st.id',
        'st.movie_id',
        'st.auditorium_id',
        'st.format',
        'st.starts_at',
        'st.ends_at',
        'st.status',
        'm.title as movie_title',
        'm.poster_url as movie_poster_url',
        'm.duration_minutes as movie_duration_minutes',
        'm.age_classification as movie_age_classification',
        'c.id as cinema_id',
        'c.name as cinema_name',
        'c.address as cinema_address',
        'c.city as cinema_city',
        'a.name as auditorium_name',
        this.db.raw(`${AVAILABLE_SEATS_SUBQUERY} AS available_seats`),
        this.db.raw(`${TOTAL_SEATS_SUBQUERY} AS total_seats`),
      );

    if (publicOnly) {
      qb.andWhere({
        'm.status': 'active',
        'a.is_active': true,
        'c.is_active': true,
      });
    }

    const row = await qb.first();
    if (!row) return null;

    const seatPrices = await this.db('ticket_prices')
      .where({ format: row.format, is_active: true })
      .select('seat_type', 'amount')
      .orderByRaw("CASE seat_type WHEN 'standard' THEN 1 WHEN 'vip' THEN 2 WHEN 'couple' THEN 3 ELSE 4 END ASC");

    return {
      ...row,
      seatPrices,
    };
  }

  async findPublicShowtimeById(showtimeId) {
    return this.findShowtimeById(showtimeId, { publicOnly: true });
  }

  async findCinemaIdForShowtime(showtimeId) {
    const row = await this.db('showtimes as st')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .where('st.id', showtimeId)
      .select('a.cinema_id')
      .first();
    return row?.cinema_id ?? null;
  }

  async findAuditoriumWithCinema(auditoriumId) {
    const row = await this.db('auditoriums as a')
      .join('cinemas as c', 'c.id', 'a.cinema_id')
      .where('a.id', auditoriumId)
      .select(
        'a.id',
        'a.cinema_id',
        'a.is_active as auditorium_is_active',
        'c.is_active as cinema_is_active',
        this.db.raw(
          `(SELECT COUNT(*)::int FROM seats s WHERE s.auditorium_id = a.id AND s.is_active = true) AS active_seat_count`,
        ),
        this.db.raw(`(SELECT COUNT(*)::int FROM seats s WHERE s.auditorium_id = a.id) AS total_seat_count`),
      )
      .first();
    return row ?? null;
  }

  async findMovieForScheduling(movieId) {
    return (
      (await this.db('movies')
        .where({ id: movieId })
        .select('id', 'duration_minutes', 'status')
        .first()) ?? null
    );
  }

  async countActivePricesForFormat(format) {
    const [{ count }] = await this.db('ticket_prices').where({ format, is_active: true }).count({ count: '*' });
    return Number(count);
  }

  async createShowtimeWithSeats({ movieId, auditoriumId, format, startsAt, endsAt, status }) {
    const showtimeId = await this.db.transaction(async (trx) => {
      const [inserted] = await trx('showtimes')
        .insert({
          movie_id: movieId,
          auditorium_id: auditoriumId,
          format,
          starts_at: startsAt,
          ends_at: endsAt,
          status,
        })
        .returning(['id']);

      const seats = await trx('seats').where({ auditorium_id: auditoriumId }).select('id');
      if (seats.length > 0) {
        await trx('showtime_seats').insert(
          seats.map((seat) => ({
            showtime_id: inserted.id,
            seat_id: seat.id,
            status: 'available',
            current_hold_id: null,
            current_booking_id: null,
          })),
        );
      }

      return inserted.id;
    });

    return this.findShowtimeById(showtimeId, { publicOnly: false });
  }

  async hasActiveHoldsOrBookings(showtimeId) {
    const [{ holdCount }] = await this.db('seat_holds')
      .where({ showtime_id: showtimeId, status: 'active' })
      .andWhere('expires_at', '>', this.db.fn.now())
      .count({ holdCount: '*' });

    const [{ bookingCount }] = await this.db('bookings')
      .where({ showtime_id: showtimeId })
      .whereIn('status', ['pending_payment', 'confirmed'])
      .count({ bookingCount: '*' });

    return Number(holdCount) > 0 || Number(bookingCount) > 0;
  }

  async hasAnyHoldsOrBookings(showtimeId) {
    const [{ holdCount }] = await this.db('seat_holds')
      .where({ showtime_id: showtimeId })
      .count({ holdCount: '*' });
    const [{ bookingCount }] = await this.db('bookings')
      .where({ showtime_id: showtimeId })
      .count({ bookingCount: '*' });
    return Number(holdCount) > 0 || Number(bookingCount) > 0;
  }

  async updateShowtime(showtimeId, updates) {
    const patch = { updated_at: this.db.fn.now() };
    if (updates.format !== undefined) patch.format = updates.format;
    if (updates.startsAt !== undefined) patch.starts_at = updates.startsAt;
    if (updates.endsAt !== undefined) patch.ends_at = updates.endsAt;
    if (updates.status !== undefined) patch.status = updates.status;

    await this.db('showtimes').where({ id: showtimeId }).update(patch);
    return this.findShowtimeById(showtimeId, { publicOnly: false });
  }

  async deleteShowtime(showtimeId) {
    return this.db('showtimes').where({ id: showtimeId }).del();
  }

  #applyTimeSlotFilter(qb, timeSlot) {
    const hourExpr = "EXTRACT(HOUR FROM (st.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh'))";
    switch (timeSlot) {
      case 'morning':
        qb.whereRaw(`${hourExpr} < 12`);
        break;
      case 'afternoon':
        qb.whereRaw(`${hourExpr} BETWEEN 12 AND 16`);
        break;
      case 'evening':
        qb.whereRaw(`${hourExpr} BETWEEN 17 AND 21`);
        break;
      case 'night':
        qb.whereRaw(`${hourExpr} >= 22`);
        break;
      default:
        break;
    }
  }
}
