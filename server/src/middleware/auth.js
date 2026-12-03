import { errors } from '../core/errors.js';

export const ROLES = Object.freeze({
  ADMIN: 'admin',
  EDITOR: 'editor',
  VIEWER: 'viewer',
});

export const ROLE_RANK = { viewer: 1, editor: 2, admin: 3 };

/**
 * 认证中间件工厂：验证 Bearer access token 并挂载最小用户上下文。
 */
export function createAuth({ tokenService, userRepository }) {
  async function resolveUser(req) {
    const header = req.get('authorization') ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return null;
    let payload;
    try {
      payload = tokenService.verifyAccessToken(token);
    } catch {
      return null;
    }
    const user = await userRepository.findById(payload.sub);
    if (!user || user.status !== 'active') return null;
    return { id: user.id, email: user.email, name: user.name, role: user.role };
  }

  const authenticate = async (req, _res, next) => {
    const user = await resolveUser(req);
    if (!user) return next(errors.unauthorized('缺少有效的访问令牌'));
    req.user = user;
    next();
  };

  const optionalAuth = async (req, _res, next) => {
    const user = await resolveUser(req);
    if (user) req.user = user;
    next();
  };

  const requireRole = (...roles) => (req, _res, next) => {
    if (!req.user) return next(errors.unauthorized());
    if (!roles.includes(req.user.role)) return next(errors.forbidden('当前角色无权执行该操作'));
    next();
  };

  const requireMinimumRole = (minimum) => (req, _res, next) => {
    if (!req.user) return next(errors.unauthorized());
    if (ROLE_RANK[req.user.role] < ROLE_RANK[minimum]) {
      return next(errors.forbidden('当前角色无权执行该操作'));
    }
    next();
  };

  return { authenticate, optionalAuth, requireRole, requireMinimumRole };
}
