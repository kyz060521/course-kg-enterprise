function mapChunk(row) {
  if (!row) return null;
  return {
    id: row.id,
    courseId: row.course_id,
    documentFilename: row.document_filename,
    pageNo: row.page_no,
    seq: row.seq,
    text: row.text,
    contentHash: row.content_hash,
    tokenCount: row.token_count,
    extractedAt: row.extracted_at,
    extractionProvider: row.extraction_provider,
    createdAt: row.created_at,
  };
}

export function createChunkRepository(db) {
  return {
    async bulkInsert(courseId, chunks) {
      if (chunks.length === 0) return 0;
      const rows = chunks.map((chunk, index) => ({
        course_id: courseId,
        document_filename: chunk.documentFilename,
        page_no: chunk.pageNo,
        seq: index,
        text: chunk.text,
        content_hash: chunk.contentHash,
        token_count: chunk.tokenCount,
      }));
      let inserted = 0;
      // 分批写入，单批 200 条，避免超长 SQL 与内存峰值
      for (let i = 0; i < rows.length; i += 200) {
        const batch = rows.slice(i, i + 200);
        const result = await db('chunks')
          .insert(batch)
          .onConflict(['course_id', 'content_hash'])
          .ignore()
          .returning('id');
        inserted += result.length;
      }
      return inserted;
    },

    async listByCourse({ courseId, page = 1, pageSize = 20, q = '' }) {
      const query = db('chunks').where({ course_id: courseId }).orderBy('seq');
      if (q) query.whereILike('text', `%${q}%`);
      const totalQuery = db('chunks').where({ course_id: courseId });
      if (q) totalQuery.whereILike('text', `%${q}%`);
      const [{ total }] = await totalQuery.count({ total: '*' });
      const rows = await query.limit(pageSize).offset((page - 1) * pageSize);
      return { items: rows.map(mapChunk), total: Number(total) };
    },

    async getById(id) {
      return mapChunk(await db('chunks').where({ id }).first());
    },

    async listForIndex(courseId = null) {
      const query = db('chunks')
        .join('courses as c', 'c.id', 'chunks.course_id')
        .select('chunks.*', 'c.title as course_title', 'c.code as course_code')
        .orderBy('chunks.course_id')
        .orderBy('chunks.seq');
      if (courseId) query.where('chunks.course_id', courseId);
      const rows = await query;
      return rows.map((row) => ({ ...mapChunk(row), courseTitle: row.course_title, courseCode: row.course_code }));
    },

    async listByCourseAll(courseId) {
      const rows = await db('chunks').where({ course_id: courseId }).orderBy('seq');
      return rows.map(mapChunk);
    },

    async count() {
      const [{ total }] = await db('chunks').count({ total: '*' });
      return Number(total);
    },

    async countByCourse(courseId) {
      const [{ total }] = await db('chunks').where({ course_id: courseId }).count({ total: '*' });
      return Number(total);
    },

    async listPendingExtraction(courseId = null, limit = 500) {
      const query = db('chunks')
        .whereNull('extracted_at')
        .orderBy('course_id')
        .orderBy('seq')
        .limit(limit);
      if (courseId) query.where('course_id', courseId);
      const rows = await query;
      return rows.map(mapChunk);
    },

    async markExtracted(ids, provider) {
      if (ids.length === 0) return;
      await db('chunks')
        .whereIn('id', ids)
        .update({ extracted_at: db.fn.now(), extraction_provider: provider });
    },

    async listByIds(ids) {
      if (ids.length === 0) return [];
      const rows = await db('chunks').whereIn('id', ids);
      return rows.map(mapChunk);
    },

    async countPendingExtraction(courseId = null) {
      const query = db('chunks').whereNull('extracted_at');
      if (courseId) query.where('course_id', courseId);
      const [{ total }] = await query.count({ total: '*' });
      return Number(total);
    },
  };
}
