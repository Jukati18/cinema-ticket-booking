import { ApiError } from '../utils/api-error.js';

const fields = ['id', 'email', 'full_name', 'phone', 'role', 'status', 'cinema_id'];
const usesCinema = (role) => role === 'staff' || role === 'manager';

function toUser(row) {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    status: row.status,
    cinemaId: row.cinema_id,
  };
}

export class AdminUsersRepository {
  constructor(db) {
    this.db = db;
  }

  async list({ offset, pageSize }) {
    const [[{ count }], rows] = await Promise.all([
      this.db('users').count(),
      this.db('users').select(fields).orderBy('id').offset(offset).limit(pageSize),
    ]);
    return { users: rows.map(toUser), totalItems: Number(count) };
  }

  update(actorId, userId, { role, cinemaId, status }) {
    return this.db.transaction(async (trx) => {
      const accounts = await trx('users').select(fields).whereIn('id', [actorId, userId]).orderBy('id').forUpdate();
      const actor = accounts.find(({ id }) => id === actorId);
      if (actor?.role !== 'admin' || actor.status !== 'active') {
        throw new ApiError(403, 'FORBIDDEN', 'This action is not permitted');
      }
      const current = accounts.find(({ id }) => id === userId);
      if (!current) throw new ApiError(404, 'NOT_FOUND', 'User was not found');
      if (actorId === userId && (status === 'locked' || (role && role !== 'admin'))) {
        throw new ApiError(403, 'FORBIDDEN', 'Administrators cannot lock or demote their own account');
      }

      const nextRole = role ?? current.role;
      let nextCinema = cinemaId === undefined ? current.cinema_id : cinemaId;
      if (usesCinema(nextRole)) {
        if (!nextCinema || (role && cinemaId === undefined)) {
          throw new ApiError(400, 'VALIDATION_ERROR', 'A cinemaId is required for staff and managers');
        }
        const cinema = await trx('cinemas').where({ id: nextCinema }).first('id');
        if (!cinema) throw new ApiError(404, 'NOT_FOUND', 'Cinema was not found');
      } else {
        if (cinemaId && !role) {
          throw new ApiError(400, 'VALIDATION_ERROR', 'Only staff and managers can have an assigned cinema');
        }
        nextCinema = null;
      }

      const [updated] = await trx('users').where({ id: userId }).update({
        role: nextRole, cinema_id: nextCinema, status: status ?? current.status, updated_at: trx.fn.now(),
      }).returning(fields);

      if (status === 'locked') {
        await trx('refresh_tokens').where({ user_id: userId }).whereNull('revoked_at')
          .where('expires_at', '>', trx.fn.now())
          .update({ revoked_at: trx.fn.now(), revoked_reason: 'account_locked' });
      }
      return toUser(updated);
    });
  }
}
