import rateLimit from 'express-rate-limit';
import { config } from '../config/index.js';
import { errors } from '../core/errors.js';

function buildLimiter({ windowMs, limit, name }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: 'too many requests',
    handler: (_req, _res, next) => next(errors.rateLimited(`${name}请求过于频繁，请稍后再试`)),
    skip: (req) => req.path === '/health/live' || req.path === '/health/ready',
  });
}

export const apiLimiter = buildLimiter({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.max,
  name: '接口',
});

export const authLimiter = buildLimiter({
  windowMs: 15 * 60 * 1000,
  limit: config.rateLimit.authMax,
  name: '登录',
});

export const writeLimiter = buildLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  name: '写操作',
});
