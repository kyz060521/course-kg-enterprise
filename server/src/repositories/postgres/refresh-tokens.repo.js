function mapToken(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    familyId: row.family_id,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    replacedBy: row.replaced_by,
    createdAt: row.created_at,
  };
}

export function createRefreshTokenRepository(db) {
  return {
    async create({ userId, familyId, tokenHash, expiresAt, userAgent, ip }) {
      const [row] = await db('refresh_tokens')
        .insert({
          user_id: userId,
          family_id: familyId,
          token_hash: tokenHash,
          expires_at: expiresAt,
          user_agent: userAgent?.slice(0, 255),
          ip,
        })
        .returning('*');
      return mapToken(row);
    },

    async findByHash(tokenHash) {
      return mapToken(await db('refresh_tokens').where({ token_hash: tokenHash }).first());
    },

    async findById(id) {
      return mapToken(await db('refresh_tokens').where({ id }).first());
    },

    async revoke(id, replacedBy = null) {
      await db('refresh_tokens').where({ id }).whereNull('revoked_at').update({
        revoked_at: db.fn.now(),
        replaced_by: replacedBy,
      });
    },

    async revokeFamily(familyId) {
      await db('refresh_tokens').where({ family_id: familyId }).whereNull('revoked_at').update({
        revoked_at: db.fn.now(),
      });
    },

    async revokeAllForUser(userId) {
      await db('refresh_tokens').where({ user_id: userId }).whereNull('revoked_at').update({
        revoked_at: db.fn.now(),
      });
    },

    async deleteExpired(olderThanDays = 30) {
      await db('refresh_tokens')
        .where('expires_at', '<', db.raw(`now() - interval '${olderThanDays} days'`))
        .del();
    },

    async countActiveForUser(userId) {
      const [{ total }] = await db('refresh_tokens')
        .where({ user_id: userId })
        .whereNull('revoked_at')
        .where('expires_at', '>', db.fn.now())
        .count({ total: '*' });
      return Number(total);
    },
  };
}
