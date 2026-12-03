import { randomUUID } from 'node:crypto';
import { childLogger } from '../core/logger.js';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

export function requestContext(req, res, next) {
  const incoming = req.get('x-request-id');
  const requestId = incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();
  req.id = requestId;
  req.log = childLogger({ requestId });
  req.startedAt = process.hrtime.bigint();
  res.setHeader('X-Request-Id', requestId);
  next();
}

export function elapsedMs(req) {
  if (!req.startedAt) return 0;
  return Number(process.hrtime.bigint() - req.startedAt) / 1e6;
}
