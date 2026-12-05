export class ScreensRepository {
  constructor(db) {
    this.db = db;
  }

  async listActiveScreens({ cinemaId, offset, pageSize }) {
    const baseQuery = this.db('auditoriums as a')
      .join('cinemas as c', 'c.id', 'a.cinema_id')
      .where({
        'a.is_active': true,
        'c.is_active': true,
      });

    if (cinemaId) {
      baseQuery.andWhere('a.cinema_id', cinemaId);
    }

    const [{ count }] = await baseQuery.clone().count({ count: '*' });

    const rows = await baseQuery
      .clone()
      .select(
        'a.id',
        'a.cinema_id',
        'c.name as cinema_name',
        'a.name',
        'a.is_active',
        this.db.raw(
          `(SELECT COUNT(*)::int FROM seats s WHERE s.auditorium_id = a.id AND s.is_active = true) AS total_seats`,
        ),
      )
      .orderBy('c.name', 'asc')
      .orderBy('a.name', 'asc')
      .orderBy('a.id', 'asc')
      .limit(pageSize)
      .offset(offset);

    return {
      rows,
      totalItems: Number(count),
    };
  }

  async findScreenById(screenId, { activeOnly = false } = {}) {
    const qb = this.db('auditoriums as a')
      .join('cinemas as c', 'c.id', 'a.cinema_id')
      .where('a.id', screenId)
      .select('a.id', 'a.cinema_id', 'c.name as cinema_name', 'a.name', 'a.is_active');

    if (activeOnly) {
      qb.andWhere({ 'a.is_active': true, 'c.is_active': true });
    }

    const row = await qb.first();
    if (!row) return null;

    const seats = await this.db('seats')
      .where({ auditorium_id: row.id })
      .select(
        'id',
        'row_label',
        'seat_number',
        'row_position',
        'column_position',
        'seat_type',
        'capacity',
        'is_active',
      )
      .orderBy('row_position', 'asc')
      .orderBy('column_position', 'asc');

    return {
      ...row,
      seats,
    };
  }

  async findCinemaIdForScreen(screenId) {
    const row = await this.db('auditoriums').where({ id: screenId }).select('cinema_id').first();
    return row?.cinema_id ?? null;
  }

  async findCinemaById(cinemaId) {
    return (await this.db('cinemas').where({ id: cinemaId }).select('id', 'is_active').first()) ?? null;
  }

  async findScreenByCinemaAndName(cinemaId, name, excludeId = null) {
    const qb = this.db('auditoriums').where({ cinema_id: cinemaId }).whereRaw('lower(name) = lower(?)', [name]);
    if (excludeId) qb.andWhereNot('id', excludeId);
    return (await qb.first()) ?? null;
  }

  async createScreen({ cinemaId, name, isActive, seats }) {
    const screenId = await this.db.transaction(async (trx) => {
      const [inserted] = await trx('auditoriums')
        .insert({
          cinema_id: cinemaId,
          name,
          is_active: isActive,
        })
        .returning(['id']);

      if (seats.length > 0) {
        await trx('seats').insert(
          seats.map((seat) => ({
            auditorium_id: inserted.id,
            row_label: seat.rowLabel,
            seat_number: seat.seatNumber,
            row_position: seat.rowPosition,
            column_position: seat.columnPosition,
            seat_type: seat.type,
            capacity: seat.type === 'couple' ? 2 : 1,
            is_active: seat.isActive,
          })),
        );
      }

      return inserted.id;
    });

    return this.findScreenById(screenId);
  }

  async updateScreen(screenId, updates) {
    const patch = { updated_at: this.db.fn.now() };
    if (updates.name !== undefined) patch.name = updates.name;
    if (updates.isActive !== undefined) patch.is_active = updates.isActive;

    await this.db('auditoriums').where({ id: screenId }).update(patch);
    return this.findScreenById(screenId);
  }

  async countShowtimesForScreen(screenId) {
    const [{ count }] = await this.db('showtimes').where({ auditorium_id: screenId }).count({ count: '*' });
    return Number(count);
  }

  async deleteScreen(screenId) {
    return this.db('auditoriums').where({ id: screenId }).del();
  }
}
