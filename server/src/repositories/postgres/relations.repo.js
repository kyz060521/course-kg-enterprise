function mapRelation(row) {
  if (!row) return null;
  return {
    id: row.id,
    sourceEntityId: row.source_entity_id,
    targetEntityId: row.target_entity_id,
    sourceName: row.source_name,
    targetName: row.target_name,
    sourceType: row.source_type,
    targetType: row.target_type,
    type: row.type,
    status: row.status,
    confidence: Number(row.confidence),
    courseIds: row.course_ids ?? [],
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createRelationRepository(db) {
  return {
    async upsertMany(relations) {
      if (relations.length === 0) return [];
      const unique = new Map();
      for (const relation of relations) {
        unique.set(`${relation.sourceEntityId}|${relation.type}|${relation.targetEntityId}`, relation);
      }
      const values = [...unique.values()].map((item) => ({
        source_entity_id: item.sourceEntityId,
        target_entity_id: item.targetEntityId,
        type: item.type,
        confidence: item.confidence ?? 0.5,
        course_ids: JSON.stringify(item.courseIds ?? []),
        source: item.source ?? 'llm',
      }));
      const rows = await db('relations')
        .insert(values)
        .onConflict(['source_entity_id', 'target_entity_id', 'type'])
        .merge({
          confidence: db.raw('GREATEST(relations.confidence, EXCLUDED.confidence)'),
          updated_at: db.fn.now(),
        })
        .returning('*');
      return rows.map(mapRelation);
    },

    async list({ status, type, q, courseId, page = 1, pageSize = 20 }) {
      const base = db('relations as r')
        .join('entities as s', 's.id', 'r.source_entity_id')
        .join('entities as t', 't.id', 'r.target_entity_id')
        .select(
          'r.*',
          's.name as source_name',
          's.type as source_type',
          't.name as target_name',
          't.type as target_type',
        )
        .orderBy('r.updated_at', 'desc');
      if (status) base.where('r.status', status);
      if (type) base.where('r.type', type);
      if (q) {
        base.where((builder) =>
          builder.whereILike('s.name', `%${q}%`).orWhereILike('t.name', `%${q}%`).orWhereILike('r.type', `%${q}%`),
        );
      }
      if (courseId) base.whereRaw('r.course_ids @> ?::jsonb', [JSON.stringify([courseId])]);
      const [{ total }] = await base.clone().clearSelect().clearOrder().count({ total: '*' });
      const rows = await base.limit(pageSize).offset((page - 1) * pageSize);
      return { items: rows.map(mapRelation), total: Number(total) };
    },

    async getById(id) {
      const row = await db('relations as r')
        .join('entities as s', 's.id', 'r.source_entity_id')
        .join('entities as t', 't.id', 'r.target_entity_id')
        .select('r.*', 's.name as source_name', 's.type as source_type', 't.name as target_name', 't.type as target_type')
        .where('r.id', id)
        .first();
      return mapRelation(row);
    },

    async createManual({ sourceEntityId, targetEntityId, type, courseIds, confidence = 1 }) {
      const [row] = await db('relations')
        .insert({
          source_entity_id: sourceEntityId,
          target_entity_id: targetEntityId,
          type,
          status: 'approved',
          confidence,
          course_ids: JSON.stringify(courseIds ?? []),
          source: 'manual',
        })
        .returning('*');
      return mapRelation(row);
    },

    async updateStatus(id, status) {
      const [row] = await db('relations').where({ id }).update({ status, updated_at: db.fn.now() }).returning('*');
      return mapRelation(row);
    },

    async bulkUpdateStatus(ids, status) {
      const rows = await db('relations').whereIn('id', ids).update({ status, updated_at: db.fn.now() }).returning('*');
      return rows.map(mapRelation);
    },

    async listForProjection() {
      return (await db('relations')).map(mapRelation);
    },

    async listApproved() {
      return (
        await db('relations as r')
          .join('entities as s', 's.id', 'r.source_entity_id')
          .join('entities as t', 't.id', 'r.target_entity_id')
          .where('r.status', 'approved')
          .select('r.*', 's.name as source_name', 't.name as target_name')
      ).map(mapRelation);
    },

    async countByStatus() {
      const rows = await db('relations').select('status').count({ total: '*' }).groupBy('status');
      return rows.reduce(
        (acc, row) => ({ ...acc, [row.status]: Number(row.total) }),
        { pending: 0, approved: 0, rejected: 0 },
      );
    },

    async countForEntity(entityId) {
      const [{ total }] = await db('relations')
        .where({ source_entity_id: entityId })
        .orWhere({ target_entity_id: entityId })
        .count({ total: '*' });
      return Number(total);
    },

    async listForEntity(entityId, limit = 50) {
      const rows = await db('relations as r')
        .join('entities as s', 's.id', 'r.source_entity_id')
        .join('entities as t', 't.id', 'r.target_entity_id')
        .where((builder) => builder.where('r.source_entity_id', entityId).orWhere('r.target_entity_id', entityId))
        .select('r.*', 's.name as source_name', 's.type as source_type', 't.name as target_name', 't.type as target_type')
        .limit(limit);
      return rows.map(mapRelation);
    },

    /**
     * 问答带图谱上下文：只返回已审核的一跳事实，控制注入 prompt 的规模。
     */
    async neighborsForEntities(entityIds, limit = 30) {
      if (entityIds.length === 0) return [];
      const rows = await db('relations as r')
        .join('entities as s', 's.id', 'r.source_entity_id')
        .join('entities as t', 't.id', 'r.target_entity_id')
        .where('r.status', 'approved')
        .where((builder) => builder.whereIn('r.source_entity_id', entityIds).orWhereIn('r.target_entity_id', entityIds))
        .select(
          'r.id',
          'r.type',
          's.id as source_id',
          's.name as source_name',
          's.type as source_type',
          't.id as target_id',
          't.name as target_name',
          't.type as target_type',
        )
        .limit(limit);
      return rows.map((row) => ({
        id: row.id,
        type: row.type,
        source: { id: row.source_id, name: row.source_name, type: row.source_type },
        target: { id: row.target_id, name: row.target_name, type: row.target_type },
      }));
    },

    async remove(id) {
      return db('relations').where({ id }).del();
    },

    async count() {
      const [{ total }] = await db('relations').count({ total: '*' });
      return Number(total);
    },
  };
}
