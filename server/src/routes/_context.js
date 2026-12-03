export function contextOf(req) {
  return {
    actor: req.user ?? null,
    requestId: req.id,
    ip: req.ip,
    userAgent: req.get('user-agent') ?? '',
  };
}
