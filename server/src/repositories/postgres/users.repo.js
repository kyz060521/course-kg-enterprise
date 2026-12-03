function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    name: row.name,
    role: row.role,
    status: row.status,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createUserRepository(db) {
  return {
    async findById(id) {
      return mapUser(await db('users').where({ id }).first());
    },

    async findByEmail(email) {
      return mapUser(await db('users').whereRaw('lower(email) = ?', [email.toLowerCase()]).first());
    },

    async list({ page, pageSize, q, role, status }) {
      const query = db('users').orderBy('created_at', 'desc');
      if (q) query.where((builder) => builder.whereILike('email', `%${q}%`).orWhereILike('name', `%${q}%`));
      if (role) query.where({ role });
      if (status) query.where({ status });
      const totalQuery = query.clone().clearSelect().clearOrder().count({ total: '*' });
      const rows = await query.limit(pageSize).offset((page - 1) * pageSize);
      const [{ total }] = await totalQuery;
      return { items: rows.map(mapUser), total: Number(total) };
    },

    async create({ email, passwordHash, name, role = 'viewer', status = 'active' }) {
      const [row] = await db('users')
        .insert({ email: email.toLowerCase(), password_hash: passwordHash, name, role, status })
        .returning('*');
      return mapUser(row);
    },

    async update(id, patch) {
      const values = { updated_at: db.fn.now() };
      if (patch.name !== undefined) values.name = patch.name;
      if (patch.role !== undefined) values.role = patch.role;
      if (patch.status !== undefined) values.status = patch.status;
      if (patch.passwordHash !== undefined) values.password_hash = patch.passwordHash;
      if (patch.lastLoginAt !== undefined) values.last_login_at = patch.lastLoginAt;
      const [row] = await db('users').where({ id }).update(values).returning('*');
      return mapUser(row);
    },

    async count() {
      const [{ total }] = await db('users').count({ total: '*' });
      return Number(total);
    },

    async countActiveAdmins() {
      const [{ total }] = await db('users').where({ role: 'admin', status: 'active' }).count({ total: '*' });
      return Number(total);
    },
  };
}
