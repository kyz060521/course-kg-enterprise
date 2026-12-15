import rateLimit from 'express-rate-limit';
import { config } from '../config/index.js';
import { errors } from '../core/errors.js';

/**
 * 限流器工厂。传入 store 时使用 Redis 共享计数（多实例同一配额），
 * 否则退回 express-rate-limit 默认的进程内计数。
 */
export function createLimiters({ store = null } = {}) {
  const shared = store ? { store, passOnStoreError: true } : {};

  function buildLimiter({ windowMs, limit, name }) {
    return rateLimit({
      windowMs,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: 'too many requests',
      handler: (_req, _res, next) => next(errors.rateLimited(`${name}请求过于频繁，请稍后再试`)),
      skip: (req) => req.path === '/health/live' || req.path === '/health/ready',
      ...shared,
    });
  }

  return {
    apiLimiter: buildLimiter({
      windowMs: config.rateLimit.windowMs,
      limit: config.rateLimit.max,
      name: '接口',
    }),
    authLimiter: buildLimiter({
      windowMs: 15 * 60 * 1000,
      limit: config.rateLimit.authMax,
      name: '登录',
    }),
    writeLimiter: buildLimiter({
      windowMs: 60 * 1000,
      limit: 60,
      name: '写操作',
    }),
  };
}

// 默认（无 Redis）实例：保持既有导入方式可用
const defaults = createLimiters();

export const apiLimiter = defaults.apiLimiter;
export const authLimiter = defaults.authLimiter;
export const writeLimiter = defaults.writeLimiter;
