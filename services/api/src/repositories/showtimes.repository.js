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

  async findPublicShowtimeById(showtimeId) {
    const row = await this.db('showtimes as st')
      .join('movies as m', 'm.id', 'st.movie_id')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .join('cinemas as c', 'c.id', 'a.cinema_id')
      .where({
        'st.id': showtimeId,
        'm.status': 'active',
        'a.is_active': true,
        'c.is_active': true,
      })
      .select(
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
        'c.address as cinema_address',
        'a.id as auditorium_id',
        'a.name as auditorium_name',
        this.db.raw(`${AVAILABLE_SEATS_SUBQUERY} AS available_seats`),
        this.db.raw(`${TOTAL_SEATS_SUBQUERY} AS total_seats`),
      )
      .first();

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
