import { elapsedMs } from './request-context.js';

export function httpLogger(req, res, next) {
  res.on('finish', () => {
    const payload = {
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Number(elapsedMs(req).toFixed(2)),
      ip: req.ip,
      userId: req.user?.id,
      requestId: req.id,
      userAgent: req.get('user-agent')?.slice(0, 200),
    };
    if (res.statusCode >= 500) req.log.error(payload, 'request failed');
    else if (res.statusCode >= 400) req.log.warn(payload, 'request rejected');
    else req.log.info(payload, 'request completed');
  });
  next();
}
