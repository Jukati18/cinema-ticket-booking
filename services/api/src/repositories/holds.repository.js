export class HoldsRepository {
  constructor(db) {
    this.db = db;
  }

  transaction(callback) {
    return this.db.transaction(callback);
  }

  async findPublicShowtimeForSeats(showtimeId, conn = this.db, { lock = false } = {}) {
    const qb = conn('showtimes as st')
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
        'm.title as movie_title',
        'c.name as cinema_name',
        'a.id as auditorium_id',
        'a.name as auditorium_name',
      );

    if (lock) {
      qb.forUpdate('st');
    }

    return (await qb.first()) ?? null;
  }

  async listShowtimeSeatRows(showtimeId, conn = this.db, { lock = false } = {}) {
    const qb = conn('showtime_seats as ss')
      .join('seats as s', 's.id', 'ss.seat_id')
      .leftJoin('seat_holds as sh', 'sh.id', 'ss.current_hold_id')
      .where('ss.showtime_id', showtimeId)
      .select(
        'ss.id as showtime_seat_id',
        'ss.status as ss_status',
        'ss.current_hold_id',
        'ss.current_booking_id',
        's.id as seat_id',
        's.row_label',
        's.seat_number',
        's.row_position',
        's.column_position',
        's.seat_type',
        's.capacity',
        's.is_active',
        'sh.status as hold_status',
        'sh.expires_at as hold_expires_at',
        'sh.user_id as hold_user_id',
        'sh.hold_token_hash as hold_token_hash',
      )
      .orderBy('s.row_position', 'asc')
      .orderBy('s.column_position', 'asc')
      .orderBy('ss.id', 'asc');

    if (lock) {
      qb.forUpdate('ss');
    }

    return qb;
  }

  async getPriceMapForFormat(format, conn = this.db) {
    const rows = await conn('ticket_prices')
      .where({ format, is_active: true })
      .select('seat_type', 'amount');
    return new Map(rows.map((r) => [r.seat_type, Number(r.amount)]));
  }

  async releaseExpiredHoldsOnShowtime(showtimeId, now, conn) {
    const expiredHolds = await conn('seat_holds as sh')
      .leftJoin('bookings as b', 'b.seat_hold_id', 'sh.id')
      .where('sh.showtime_id', showtimeId)
      .andWhere('sh.status', 'active')
      .andWhere('sh.expires_at', '<=', now)
      .whereNull('b.id')
      .select('sh.id');

    if (expiredHolds.length === 0) return;

    const expiredIds = expiredHolds.map((h) => h.id);
    await conn('showtime_seats')
      .where('showtime_id', showtimeId)
      .whereIn('current_hold_id', expiredIds)
      .update({
        status: 'available',
        current_hold_id: null,
        updated_at: now,
      });

    await conn('seat_holds')
      .whereIn('id', expiredIds)
      .andWhere('status', 'active')
      .update({
        status: 'expired',
        updated_at: now,
      });
  }

  async findOwnerActiveHold({ userId, tokenHash }, now, conn) {
    if (!userId && !tokenHash) return null;

    const qb = conn('seat_holds as sh')
      .leftJoin('bookings as b', 'b.seat_hold_id', 'sh.id')
      .where('sh.status', 'active')
      .andWhere('sh.expires_at', '>', now)
      .select('sh.id', 'sh.showtime_id', 'sh.expires_at', 'b.id as booking_id')
      .forUpdate('sh');

    if (userId) {
      qb.andWhere('sh.user_id', userId);
    } else {
      qb.andWhere('sh.hold_token_hash', tokenHash);
    }

    return (await qb.first()) ?? null;
  }

  async releaseHold(holdId, now, conn) {
    await conn('showtime_seats')
      .where({ current_hold_id: holdId, status: 'held' })
      .update({
        status: 'available',
        current_hold_id: null,
        updated_at: now,
      });

    await conn('seat_holds')
      .where({ id: holdId, status: 'active' })
      .update({
        status: 'released',
        updated_at: now,
      });
  }

  async countActiveHoldsForIp(clientIp, now, { excludeHoldId = null } = {}, conn = this.db) {
    if (!clientIp) return 0;
    const qb = conn('seat_holds')
      .where('client_ip', clientIp)
      .andWhere('status', 'active')
      .andWhere('expires_at', '>', now);
    if (excludeHoldId) {
      qb.andWhereNot('id', excludeHoldId);
    }
    const [{ count }] = await qb.count({ count: '*' });
    return Number(count);
  }

  async insertHold({ showtimeId, userId, tokenHash, clientIp = null, createdAt, expiresAt }, conn) {
    const [hold] = await conn('seat_holds')
      .insert({
        showtime_id: showtimeId,
        user_id: userId ?? null,
        hold_token_hash: tokenHash,
        client_ip: clientIp,
        status: 'active',
        created_at: createdAt,
        expires_at: expiresAt,
        updated_at: createdAt,
      })
      .returning(['id', 'showtime_id', 'status', 'created_at', 'expires_at']);
    return hold;
  }

  async assignSeatsToHold(showtimeId, seatIds, holdId, now, conn) {
    await conn('showtime_seats')
      .where('showtime_id', showtimeId)
      .whereIn('seat_id', seatIds)
      .update({
        status: 'held',
        current_hold_id: holdId,
        current_booking_id: null,
        updated_at: now,
      });
  }

  async findHoldWithShowtime(holdId, conn = this.db, { lock = false } = {}) {
    const qb = conn('seat_holds as sh')
      .join('showtimes as st', 'st.id', 'sh.showtime_id')
      .join('movies as m', 'm.id', 'st.movie_id')
      .join('auditoriums as a', 'a.id', 'st.auditorium_id')
      .join('cinemas as c', 'c.id', 'a.cinema_id')
      .leftJoin('bookings as b', 'b.seat_hold_id', 'sh.id')
      .where('sh.id', holdId)
      .select(
        'sh.id',
        'sh.showtime_id',
        'sh.user_id',
        'sh.hold_token_hash',
        'sh.status',
        'sh.created_at',
        'sh.expires_at',
        'b.id as booking_id',
        'st.format',
        'st.starts_at',
        'st.status as showtime_status',
        'm.title as movie_title',
        'c.name as cinema_name',
        'a.id as auditorium_id',
        'a.name as auditorium_name',
      );

    if (lock) {
      qb.forUpdate('sh');
    }

    return (await qb.first()) ?? null;
  }

  async listHeldSeats(holdId, format, conn = this.db) {
    const priceMap = await this.getPriceMapForFormat(format, conn);
    const rows = await conn('showtime_seats as ss')
      .join('seats as s', 's.id', 'ss.seat_id')
      .where('ss.current_hold_id', holdId)
      .select('s.id', 's.row_label', 's.seat_number', 's.seat_type', 's.capacity')
      .orderBy('s.row_position', 'asc')
      .orderBy('s.column_position', 'asc');

    return rows.map((r) => ({
      id: r.id,
      label: `${r.row_label}${r.seat_number}`,
      type: r.seat_type,
      capacity: Number(r.capacity),
      priceAmount: priceMap.get(r.seat_type) ?? 0,
    }));
  }
}
