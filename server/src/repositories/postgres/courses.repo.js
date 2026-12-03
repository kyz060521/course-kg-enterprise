function mapCourse(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    sourceFilename: row.source_filename,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    chunkCount: row.chunk_count === undefined ? undefined : Number(row.chunk_count),
  };
}

export function createCourseRepository(db) {
  return {
    async list({ q = '', page = 1, pageSize = 20 } = {}) {
      const query = db('courses as c')
        .leftJoin('chunks as ch', 'ch.course_id', 'c.id')
        .select('c.*')
        .countDistinct({ chunk_count: 'ch.id' })
        .groupBy('c.id')
        .orderBy('c.created_at', 'desc');
      if (q) query.where((builder) => builder.whereILike('c.title', `%${q}%`).orWhereILike('c.code', `%${q}%`));
      const totalQuery = db('courses as c');
      if (q) totalQuery.where((builder) => builder.whereILike('c.title', `%${q}%`).orWhereILike('c.code', `%${q}%`));
      const [{ total }] = await totalQuery.count({ total: '*' });
      const rows = await query.limit(pageSize).offset((page - 1) * pageSize);
      return { items: rows.map(mapCourse), total: Number(total) };
    },

    async count() {
      const [{ total }] = await db('courses').count({ total: '*' });
      return Number(total);
    },

    async getById(id) {
      const row = await db('courses as c')
        .leftJoin('chunks as ch', 'ch.course_id', 'c.id')
        .select('c.*')
        .countDistinct({ chunk_count: 'ch.id' })
        .where('c.id', id)
        .groupBy('c.id')
        .first();
      return mapCourse(row);
    },

    async findByCode(code) {
      return mapCourse(await db('courses').where({ code }).first());
    },

    async create({ code, title, description, sourceFilename, createdBy }) {
      const [row] = await db('courses')
        .insert({
          code,
          title,
          description,
          source_filename: sourceFilename,
          created_by: createdBy ?? null,
        })
        .returning('*');
      return mapCourse(row);
    },

    async update(id, patch) {
      const values = { updated_at: db.fn.now() };
      if (patch.title !== undefined) values.title = patch.title;
      if (patch.description !== undefined) values.description = patch.description;
      if (patch.code !== undefined) values.code = patch.code;
      const [row] = await db('courses').where({ id }).update(values).returning('*');
      return mapCourse(row);
    },

    async remove(id) {
      return db('courses').where({ id }).del();
    },

    async distribution() {
      const rows = await db('courses as c')
        .leftJoin('chunks as ch', 'ch.course_id', 'c.id')
        .select('c.id', 'c.title')
        .countDistinct({ chunks: 'ch.id' })
        .groupBy('c.id', 'c.title')
        .orderBy('chunks', 'desc');
      return rows.map((row) => ({ id: row.id, title: row.title, chunks: Number(row.chunks) }));
    },
  };
}
