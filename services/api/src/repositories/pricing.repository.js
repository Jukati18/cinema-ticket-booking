import { randomUUID } from 'node:crypto';

export class PricingRepository {
  constructor(db) {
    this.db = db;
  }

  async listCombos({ includeInactive = false, offset, pageSize }) {
    const baseQuery = this.db('combos');
    if (!includeInactive) {
      baseQuery.where('combos.is_active', true);
    }

    const [{ count }] = await baseQuery.clone().count({ count: '*' });
    const rows = await baseQuery
      .clone()
      .select('id', 'name', 'description', 'price', 'is_active')
      .orderBy('price', 'asc')
      .orderBy('name', 'asc')
      .orderBy('id', 'asc')
      .limit(pageSize)
      .offset(offset);

    return {
      rows,
      totalItems: Number(count),
    };
  }

  async findComboById(comboId, { activeOnly = false } = {}) {
    const qb = this.db('combos')
      .where({ id: comboId })
      .select('id', 'name', 'description', 'price', 'is_active');
    if (activeOnly) qb.andWhere('is_active', true);
    return (await qb.first()) ?? null;
  }

  async findComboByName(name, excludeId = null) {
    const qb = this.db('combos').whereRaw('lower(name) = lower(?)', [name]);
    if (excludeId) qb.andWhereNot('id', excludeId);
    return (await qb.first()) ?? null;
  }

  async createCombo({ name, description, priceAmount, isActive }) {
    const [row] = await this.db('combos')
      .insert({
        name,
        description: description ?? '',
        price: priceAmount,
        is_active: isActive,
      })
      .returning(['id', 'name', 'description', 'price', 'is_active']);
    return row;
  }

  async updateCombo(comboId, updates) {
    const patch = { updated_at: this.db.fn.now() };
    if (updates.name !== undefined) patch.name = updates.name;
    if (updates.description !== undefined) patch.description = updates.description ?? '';
    if (updates.priceAmount !== undefined) patch.price = updates.priceAmount;
    if (updates.isActive !== undefined) patch.is_active = updates.isActive;

    const [row] = await this.db('combos')
      .where({ id: comboId })
      .update(patch)
      .returning(['id', 'name', 'description', 'price', 'is_active']);
    return row ?? null;
  }

  async countBookingUsagesForCombo(comboId) {
    const [{ count }] = await this.db('booking_combos').where({ combo_id: comboId }).count({ count: '*' });
    return Number(count);
  }

  async deleteCombo(comboId) {
    return this.db('combos').where({ id: comboId }).del();
  }

  async listTicketPrices({ format, seatType, includeInactive, offset, pageSize }) {
    const baseQuery = this.db('ticket_prices');
    if (!includeInactive) {
      baseQuery.where('is_active', true);
    }
    if (format) {
      baseQuery.andWhere('format', format);
    }
    if (seatType) {
      baseQuery.andWhere('seat_type', seatType);
    }

    const [{ count }] = await baseQuery.clone().count({ count: '*' });
    const rows = await baseQuery
      .clone()
      .select('id', 'format', 'seat_type', 'amount', 'is_active')
      .orderByRaw("CASE format WHEN '2D' THEN 1 WHEN '3D' THEN 2 WHEN 'IMAX' THEN 3 ELSE 4 END ASC")
      .orderByRaw("CASE seat_type WHEN 'standard' THEN 1 WHEN 'vip' THEN 2 WHEN 'couple' THEN 3 ELSE 4 END ASC")
      .limit(pageSize)
      .offset(offset);

    return {
      rows,
      totalItems: Number(count),
    };
  }

  async findTicketPriceById(priceId) {
    return (
      (await this.db('ticket_prices')
        .where({ id: priceId })
        .select('id', 'format', 'seat_type', 'amount', 'is_active')
        .first()) ?? null
    );
  }

  async upsertTicketPrices(prices) {
    return this.db.transaction(async (trx) => {
      const now = trx.fn.now();
      for (const item of prices) {
        await trx('ticket_prices')
          .insert({
            id: randomUUID(),
            format: item.format,
            seat_type: item.seatType,
            amount: item.priceAmount,
            is_active: item.isActive,
            updated_at: now,
          })
          .onConflict(['format', 'seat_type'])
          .merge({
            amount: item.priceAmount,
            is_active: item.isActive,
            updated_at: now,
          });
      }

      return trx('ticket_prices')
        .whereIn(
          ['format', 'seat_type'],
          prices.map((p) => [p.format, p.seatType]),
        )
        .select('id', 'format', 'seat_type', 'amount', 'is_active')
        .orderByRaw("CASE format WHEN '2D' THEN 1 WHEN '3D' THEN 2 WHEN 'IMAX' THEN 3 ELSE 4 END ASC")
        .orderByRaw("CASE seat_type WHEN 'standard' THEN 1 WHEN 'vip' THEN 2 WHEN 'couple' THEN 3 ELSE 4 END ASC");
    });
  }

  async updateTicketPrice(priceId, updates) {
    const patch = { updated_at: this.db.fn.now() };
    if (updates.priceAmount !== undefined) patch.amount = updates.priceAmount;
    if (updates.isActive !== undefined) patch.is_active = updates.isActive;

    const [row] = await this.db('ticket_prices')
      .where({ id: priceId })
      .update(patch)
      .returning(['id', 'format', 'seat_type', 'amount', 'is_active']);
    return row ?? null;
  }
}
