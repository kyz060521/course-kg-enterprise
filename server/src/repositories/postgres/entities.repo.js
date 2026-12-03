function mapEntity(row) {
  if (!row) return null;
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    type: row.type,
    description: row.description,
    status: row.status,
    confidence: Number(row.confidence),
    courseIds: row.course_ids ?? [],
    source: row.source,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function dedupeCandidates(candidates) {
  const map = new Map();
  for (const candidate of candidates) {
    const existing = map.get(candidate.key);
    if (!existing) {
      map.set(candidate.key, { ...candidate });
      continue;
    }
    existing.courseIds = [...new Set([...(existing.courseIds ?? []), ...(candidate.courseIds ?? [])])];
    existing.confidence = Math.max(existing.confidence ?? 0, candidate.confidence ?? 0);
    if (!existing.description && candidate.description) existing.description = candidate.description;
  }
  return [...map.values()];
}

export function createEntityRepository(db) {
  return {
    /**
     * 批量 upsert 候选实体。key 是归一化后的业务主键：
     * 同一实体在多个课程/分块出现时合并 courseIds，不覆盖已经人工审核过的 status。
     */
    async upsertCandidates(candidates) {
      const unique = dedupeCandidates(candidates);
      if (unique.length === 0) return [];

      const values = unique.map((item) => ({
        key: item.key,
        name: item.name,
        type: item.type,
        description: item.description ?? '',
        confidence: item.confidence ?? 0.5,
        course_ids: JSON.stringify(item.courseIds ?? []),
        source: item.source ?? 'llm',
        created_by: item.createdBy ?? null,
      }));

      const rows = await db('entities')
        .insert(values)
        .onConflict('key')
        .merge({
          name: db.raw('EXCLUDED.name'),
          type: db.raw('EXCLUDED.type'),
          description: db.raw("COALESCE(NULLIF(EXCLUDED.description, ''), entities.description)"),
          confidence: db.raw('GREATEST(entities.confidence, EXCLUDED.confidence)'),
          course_ids: db.raw(`(
            SELECT COALESCE(jsonb_agg(DISTINCT value), '[]'::jsonb)
            FROM jsonb_array_elements(entities.course_ids || EXCLUDED.course_ids) AS value
          )`),
          updated_at: db.fn.now(),
        })
        .returning('*');

      return rows.map(mapEntity);
    },

    async findByKeys(keys) {
      if (keys.length === 0) return [];
      return (await db('entities').whereIn('key', keys)).map(mapEntity);
    },

    async getById(id) {
      return mapEntity(await db('entities').where({ id }).first());
    },

    async findByKey(key) {
      return mapEntity(await db('entities').where({ key }).first());
    },

    async list({ status, type, q, courseId, page = 1, pageSize = 20 }) {
      const query = db('entities').orderBy('updated_at', 'desc');
      if (status) query.where({ status });
      if (type) query.where({ type });
      if (q) query.where((builder) => builder.whereILike('name', `%${q}%`).orWhereILike('description', `%${q}%`));
      if (courseId) query.whereRaw('course_ids @> ?::jsonb', [JSON.stringify([courseId])]);
      const totalQuery = query.clone().clearOrder().clearSelect();
      const [{ total }] = await totalQuery.count({ total: '*' });
      const rows = await query.limit(pageSize).offset((page - 1) * pageSize);
      return { items: rows.map(mapEntity), total: Number(total) };
    },

    async createManual({ key, name, type, description, courseId, createdBy }) {
      const [row] = await db('entities')
        .insert({
          key,
          name,
          type,
          description: description ?? '',
          course_ids: JSON.stringify(courseId ? [courseId] : []),
          source: 'manual',
          status: 'approved',
          confidence: 1,
          created_by: createdBy ?? null,
        })
        .returning('*');
      return mapEntity(row);
    },

    async update(id, patch) {
      const values = { updated_at: db.fn.now() };
      for (const [from, to] of [
        ['key', 'key'],
        ['name', 'name'],
        ['type', 'type'],
        ['description', 'description'],
        ['status', 'status'],
      ]) {
        if (patch[from] !== undefined) values[to] = patch[from];
      }
      const [row] = await db('entities').where({ id }).update(values).returning('*');
      return mapEntity(row);
    },

    async bulkUpdateStatus(ids, status) {
      const rows = await db('entities')
        .whereIn('id', ids)
        .update({ status, updated_at: db.fn.now() })
        .returning('*');
      return rows.map(mapEntity);
    },

    async remove(id) {
      return db('entities').where({ id }).del();
    },

    async listForProjection() {
      return (await db('entities').orderBy('created_at')).map(mapEntity);
    },

    async countByStatus() {
      const rows = await db('entities').select('status').count({ total: '*' }).groupBy('status');
      return rows.reduce(
        (acc, row) => ({ ...acc, [row.status]: Number(row.total) }),
        { pending: 0, approved: 0, rejected: 0 },
      );
    },

    async searchByName(q, limit = 10) {
      if (!q) return [];
      return (
        await db('entities')
          .whereILike('name', `%${q}%`)
          .orWhereILike('description', `%${q}%`)
          .orderBy('confidence', 'desc')
          .limit(limit)
      ).map(mapEntity);
    },

    async count() {
      const [{ total }] = await db('entities').count({ total: '*' });
      return Number(total);
    },

    async findMentionedByQuestion(question, limit = 20) {
      const tokens = new Set();
      for (const part of question.split(/[\s,，。；;:：()（）"'“”]+/)) {
        if (part.length >= 2) tokens.add(part);
      }
      return this.findApprovedMatchingTokens([...tokens], limit);
    },

    async findApprovedMatchingTokens(tokens, limit = 15) {
      const unique = [...new Set(tokens.filter((token) => token.length >= 2))].slice(0, 12);
      if (unique.length === 0) return [];
      const query = db('entities').where('status', 'approved');
      query.where((builder) => {
        unique.forEach((token, index) => {
          if (index === 0) builder.whereILike('name', `%${token}%`);
          else builder.orWhereILike('name', `%${token}%`);
        });
      });
      return (await query.orderBy('confidence', 'desc').limit(limit)).map(mapEntity);
    },
  };
}
