function mapQaLog(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    courseId: row.course_id,
    question: row.question,
    answer: row.answer,
    citations: row.citations ?? [],
    graphContext: row.graph_context ?? [],
    latencyMs: row.latency_ms,
    status: row.status,
    provider: row.provider,
    requestId: row.request_id,
    createdAt: row.created_at,
  };
}

export function createQaRepository(db) {
  return {
    async log({ userId, courseId, question, answer, citations, graphContext, latencyMs, status, provider, requestId }) {
      const [row] = await db('qa_logs')
        .insert({
          user_id: userId ?? null,
          course_id: courseId ?? null,
          question,
          answer,
          citations: JSON.stringify(citations ?? []),
          graph_context: JSON.stringify(graphContext ?? []),
          latency_ms: Math.round(latencyMs ?? 0),
          status,
          provider,
          request_id: requestId,
        })
        .returning('*');
      return mapQaLog(row);
    },

    async listForUser({ userId, page = 1, pageSize = 20, q }) {
      const query = db('qa_logs').where({ user_id: userId }).orderBy('created_at', 'desc');
      if (q) query.whereILike('question', `%${q}%`);
      const [{ total }] = await query.clone().clearOrder().count({ total: '*' });
      const rows = await query.limit(pageSize).offset((page - 1) * pageSize);
      return { items: rows.map(mapQaLog), total: Number(total) };
    },

    async count() {
      const [{ total }] = await db('qa_logs').count({ total: '*' });
      return Number(total);
    },

    async countSince(days = 7) {
      const [{ total }] = await db('qa_logs')
        .where('created_at', '>', db.raw(`now() - interval '${days} days'`))
        .count({ total: '*' });
      return Number(total);
    },

    async avgLatency() {
      const [row] = await db('qa_logs').avg({ avg: 'latency_ms' });
      return row.avg ? Number(row.avg) : 0;
    },

    async dailyTrend(days = 14) {
      const rows = await db('qa_logs')
        .select(db.raw("to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as day"))
        .count({ total: '*' })
        .where('created_at', '>', db.raw(`now() - interval '${days} days'`))
        .groupByRaw("date_trunc('day', created_at)")
        .orderBy('day');
      return rows.map((row) => ({ day: row.day, count: Number(row.total) }));
    },
  };
}
