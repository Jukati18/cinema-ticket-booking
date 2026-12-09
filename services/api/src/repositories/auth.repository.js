export class AuthRepository {
  constructor(database) {
    this.db = database;
  }

  findUserByEmail(email) {
    return this.db('users').whereRaw('lower(email) = lower(?)', [email]).first();
  }

  findUserById(id) {
    return this.db('users').where({ id }).first();
  }

  async markEmailVerified({ id, email }, now) {
    const updated = await this.db('users')
      .where({ id, email, status: 'active' })
      .whereNull('email_verified_at')
      .update({ email_verified_at: now, updated_at: now });
    return updated === 1;
  }

  async createUser(user) {
    const [created] = await this.db('users').insert(user).returning('*');
    return created;
  }

  async createRefreshToken(token) {
    const [created] = await this.db('refresh_tokens').insert(token).returning('*');
    return created;
  }

  async revokeRefreshSession(tokenHash, now) {
    await this.db.transaction(async (trx) => {
      const token = await trx('refresh_tokens').where({ token_hash: tokenHash }).forUpdate().first();
      if (!token) return;
      await trx('refresh_tokens').where({ family_id: token.family_id }).whereNull('revoked_at')
        .update({ revoked_at: now, revoked_reason: 'logout' });
    });
  }

  async updateProfile(userId, changes) {
    const [updated] = await this.db('users')
      .where({ id: userId })
      .update({ ...changes, updated_at: this.db.fn.now() })
      .returning('*');
    return updated;
  }

  async rotateRefreshToken({ tokenHash, newTokenHash, newExpiresAt, now }) {
    return this.db.transaction(async (trx) => {
      const current = await trx('refresh_tokens').where({ token_hash: tokenHash }).forUpdate().first();
      if (!current) return { status: 'invalid' };

      if (current.revoked_at) {
        await trx('refresh_tokens')
          .where({ family_id: current.family_id })
          .whereNull('revoked_at')
          .update({ revoked_at: now, revoked_reason: 'reuse_detected' });
        return { status: 'reused' };
      }

      if (new Date(current.expires_at) <= now) {
        await trx('refresh_tokens').where({ id: current.id }).update({ revoked_at: now, revoked_reason: 'expired' });
        return { status: 'expired' };
      }

      const user = await trx('users').where({ id: current.user_id }).first();
      if (!user || user.status !== 'active' || !user.email_verified_at) return { status: 'invalid' };

      const [replacement] = await trx('refresh_tokens')
        .insert({
          user_id: current.user_id,
          family_id: current.family_id,
          token_hash: newTokenHash,
          expires_at: newExpiresAt,
        })
        .returning('*');

      await trx('refresh_tokens').where({ id: current.id }).update({
        revoked_at: now,
        revoked_reason: 'rotated',
        replaced_by_id: replacement.id,
      });

      return { status: 'rotated', user };
    });
  }
}
