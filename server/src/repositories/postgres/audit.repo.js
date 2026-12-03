function mapAudit(row) {
  if (!row) return null;
  return {
    id: row.id,
    actorId: row.actor_id,
    actorEmail: row.actor_email,
    action: row.action,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    requestId: row.request_id,
    ip: row.ip,
    userAgent: row.user_agent,
    metadata: row.metadata ?? {},
    createdAt: row.created_at,
  };
}

export function createAuditRepository(db) {
  return {
    async record({ actor, action, resourceType, resourceId, requestId, ip, userAgent, metadata }) {
      await db('audit_logs').insert({
        actor_id: actor?.id ?? null,
        actor_email: actor?.email ?? null,
        action,
        resource_type: resourceType,
        resource_id: resourceId ? String(resourceId) : null,
        request_id: requestId,
        ip,
        user_agent: userAgent?.slice(0, 255),
        metadata: JSON.stringify(metadata ?? {}),
      });
    },

    async list({ action, actorId, page = 1, pageSize = 20 }) {
      const query = db('audit_logs').orderBy('created_at', 'desc');
      if (action) query.where({ action });
      if (actorId) query.where({ actor_id: actorId });
      const [{ total }] = await query.clone().clearOrder().count({ total: '*' });
      const rows = await query.limit(pageSize).offset((page - 1) * pageSize);
      return { items: rows.map(mapAudit), total: Number(total) };
    },

    async count() {
      const [{ total }] = await db('audit_logs').count({ total: '*' });
      return Number(total);
    },
  };
}
