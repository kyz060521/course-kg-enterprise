function mapJob(row) {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    courseId: row.course_id,
    createdBy: row.created_by,
    total: row.total,
    processed: row.processed,
    failed: row.failed,
    attempts: row.attempts,
    payload: row.payload ?? {},
    error: row.error,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createImportJobRepository(db) {
  return {
    async create({ type, courseId = null, createdBy = null, payload = {}, total = 0 }) {
      const [row] = await db('import_jobs')
        .insert({ type, course_id: courseId, created_by: createdBy, payload, total })
        .returning('*');
      return mapJob(row);
    },

    async getById(id) {
      return mapJob(await db('import_jobs').where({ id }).first());
    },

    async list({ status, type, page = 1, pageSize = 20 }) {
      const query = db('import_jobs').orderBy('created_at', 'desc');
      if (status) query.where({ status });
      if (type) query.where({ type });
      const totalQuery = query.clone().clearOrder();
      const [{ total }] = await totalQuery.count({ total: '*' });
      const rows = await query.limit(pageSize).offset((page - 1) * pageSize);
      return { items: rows.map(mapJob), total: Number(total) };
    },

    /**
     * 以 PostgreSQL 行锁作为任务队列：多实例部署时用 FOR UPDATE SKIP LOCKED 竞争任务，
     * 不引入 Redis 也能保证同一任务只被一个 worker 领取。
     */
    async claimNext() {
      return db.transaction(async (trx) => {
        const row = await trx('import_jobs')
          .where({ status: 'queued' })
          .orderBy('created_at', 'asc')
          .forUpdate()
          .skipLocked()
          .first();
        if (!row) return null;
        const [updated] = await trx('import_jobs')
          .where({ id: row.id })
          .update({
            status: 'running',
            locked_at: trx.fn.now(),
            started_at: row.started_at ?? trx.fn.now(),
            attempts: row.attempts + 1,
            updated_at: trx.fn.now(),
          })
          .returning('*');
        return mapJob(updated);
      });
    },

    async updateProgress(id, { total, processed, failed }) {
      const values = { updated_at: db.fn.now() };
      if (total !== undefined) values.total = total;
      if (processed !== undefined) values.processed = processed;
      if (failed !== undefined) values.failed = failed;
      await db('import_jobs').where({ id }).update(values);
    },

    async finish(id, { status, error = null, processed, failed, total }) {
      const values = {
        status,
        error,
        finished_at: db.fn.now(),
        locked_at: null,
        updated_at: db.fn.now(),
      };
      if (processed !== undefined) values.processed = processed;
      if (failed !== undefined) values.failed = failed;
      if (total !== undefined) values.total = total;
      const [row] = await db('import_jobs').where({ id }).update(values).returning('*');
      return mapJob(row);
    },

    async retry(id) {
      const [row] = await db('import_jobs')
        .where({ id })
        .whereIn('status', ['failed', 'partial', 'succeeded'])
        .update({
          status: 'queued',
          error: null,
          locked_at: null,
          finished_at: null,
          updated_at: db.fn.now(),
        })
        .returning('*');
      return mapJob(row);
    },

    /**
     * 进程崩溃恢复：运行中且锁定超过阈值的任务重新排队，避免永久卡死。
     */
    async recoverStale(staleMinutes = 15) {
      const rows = await db('import_jobs')
        .where({ status: 'running' })
        .where('locked_at', '<', db.raw(`now() - interval '${staleMinutes} minutes'`))
        .update({ status: 'queued', locked_at: null, updated_at: db.fn.now() })
        .returning('*');
      return rows.map(mapJob);
    },

    async countQueued() {
      const [{ total }] = await db('import_jobs').where({ status: 'queued' }).count({ total: '*' });
      return Number(total);
    },

    async stats() {
      const rows = await db('import_jobs').select('status').count({ total: '*' }).groupBy('status');
      return rows.reduce(
        (acc, row) => ({ ...acc, [row.status]: Number(row.total) }),
        { queued: 0, running: 0, succeeded: 0, partial: 0, failed: 0 },
      );
    },

    async recent(limit = 5) {
      return (await db('import_jobs').orderBy('created_at', 'desc').limit(limit)).map(mapJob);
    },
  };
}
