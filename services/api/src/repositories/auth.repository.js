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
    return this.db.transaction(async (trx) => {
      const user = await trx('users').where({ id: token.user_id }).forUpdate().first();
      if (user?.status !== 'active' || !user.email_verified_at) return null;
      await trx('refresh_tokens').insert(token);
      return user;
    });
  }

  async revokeRefreshSession(tokenHash, now) {
    await this.db.transaction(async (trx) => {
      // All session writes acquire the account row before touching its token rows.
      const token = await trx('refresh_tokens').where({ token_hash: tokenHash }).first('user_id', 'family_id');
      if (!token) return;
      await trx('users').where({ id: token.user_id }).forUpdate().first('id');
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
      const tokenOwner = await trx('refresh_tokens').where({ token_hash: tokenHash }).first('user_id');
      if (!tokenOwner) return { status: 'invalid' };
      const user = await trx('users').where({ id: tokenOwner.user_id }).forUpdate().first();
      if (!user || user.status !== 'active' || !user.email_verified_at) return { status: 'invalid' };

      const current = await trx('refresh_tokens').where({ token_hash: tokenHash }).forUpdate().first();
      if (!current) return { status: 'invalid' };
      if (current.revoked_reason === 'account_locked') return { status: 'invalid' };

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
