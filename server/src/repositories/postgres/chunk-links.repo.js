export function createChunkLinkRepository(db) {
  return {
    async upsertMany(links) {
      if (links.length === 0) return;
      const values = links.map((link) => ({
        chunk_id: link.chunkId,
        entity_id: link.entityId,
        weight: link.weight ?? 0.5,
      }));
      await db('chunk_entity_links')
        .insert(values)
        .onConflict(['chunk_id', 'entity_id'])
        .merge({ weight: db.raw('GREATEST(chunk_entity_links.weight, EXCLUDED.weight)') });
    },

    async listByChunks(chunkIds) {
      if (chunkIds.length === 0) return [];
      const rows = await db('chunk_entity_links as l')
        .join('entities as e', 'e.id', 'l.entity_id')
        .whereIn('l.chunk_id', chunkIds)
        .select('l.chunk_id', 'l.entity_id', 'l.weight', 'e.key', 'e.name', 'e.status');
      return rows.map((row) => ({
        chunkId: row.chunk_id,
        entityId: row.entity_id,
        weight: Number(row.weight),
        key: row.key,
        name: row.name,
        status: row.status,
      }));
    },

    async listAll() {
      const rows = await db('chunk_entity_links as l')
        .join('entities as e', 'e.id', 'l.entity_id')
        .select('l.chunk_id', 'l.entity_id', 'l.weight', 'e.key', 'e.name', 'e.status');
      return rows.map((row) => ({
        chunkId: row.chunk_id,
        entityId: row.entity_id,
        weight: Number(row.weight),
        key: row.key,
        name: row.name,
        status: row.status,
      }));
    },

    async listByEntity(entityId) {
      const rows = await db('chunk_entity_links as l')
        .join('chunks as c', 'c.id', 'l.chunk_id')
        .join('courses as co', 'co.id', 'c.course_id')
        .where('l.entity_id', entityId)
        .select('c.id', 'c.course_id', 'co.title as course_title', 'c.document_filename', 'c.page_no', 'c.text', 'l.weight');
      return rows.map((row) => ({
        chunkId: row.id,
        courseId: row.course_id,
        courseTitle: row.course_title,
        documentFilename: row.document_filename,
        pageNo: row.page_no,
        text: row.text,
        weight: Number(row.weight),
      }));
    },

    async count() {
      const [{ total }] = await db('chunk_entity_links').count({ total: '*' });
      return Number(total);
    },
  };
}
