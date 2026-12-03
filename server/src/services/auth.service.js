import bcrypt from 'bcryptjs';
import { config } from '../config/index.js';
import { errors } from '../core/errors.js';
import { hashPassword, passwordPolicyIssues, verifyPassword } from '../utils/password.js';
import { logger } from '../core/logger.js';
import { ROLES } from '../middleware/auth.js';

// 固定哑哈希，保证「账号不存在」与「密码错误」耗时一致，降低账号枚举风险
const DUMMY_HASH = bcrypt.hashSync('course-kg-dummy-password', 10);

function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name, role: user.role, status: user.status };
}

export function createAuthService({ userRepository, tokenService, auditService }) {
  async function login({ email, password, ip, userAgent, requestId }) {
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await userRepository.findByEmail(normalizedEmail);
    const passwordOk = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);

    if (!user || !passwordOk || user.status !== 'active') {
      await auditService.record({
        action: 'auth.login_failed',
        resourceType: 'user',
        requestId,
        ip,
        userAgent,
        metadata: { email: normalizedEmail, reason: !user ? 'unknown_account' : user.status !== 'active' ? 'disabled' : 'bad_password' },
      });
      throw errors.invalidCredentials();
    }

    await userRepository.update(user.id, { lastLoginAt: new Date() });
    const refreshed = { ...user, lastLoginAt: new Date() };
    const accessToken = tokenService.signAccessToken(refreshed);
    const refresh = await tokenService.issueRefreshToken(refreshed, { ip, userAgent });

    await auditService.record({
      actor: publicUser(refreshed),
      action: 'auth.login',
      resourceType: 'user',
      resourceId: user.id,
      requestId,
      ip,
      userAgent,
    });

    return {
      user: publicUser(refreshed),
      accessToken,
      accessExpiresIn: tokenService.accessTtlSeconds,
      refresh,
    };
  }

  async function refreshSession(cookieValue, { ip, userAgent }) {
    const { user, refresh } = await tokenService.rotateRefreshToken(cookieValue, { ip, userAgent });
    return {
      user: publicUser(user),
      accessToken: tokenService.signAccessToken(user),
      accessExpiresIn: tokenService.accessTtlSeconds,
      refresh,
    };
  }

  async function logout(cookieValue) {
    await tokenService.revokeRefreshToken(cookieValue);
  }

  async function bootstrapAdmin() {
    const total = await userRepository.count();
    if (total > 0) return null;
    const { email, password, name } = config.bootstrapAdmin;
    const user = await userRepository.create({
      email,
      passwordHash: await hashPassword(password),
      name,
      role: ROLES.ADMIN,
    });
    logger.warn({ email }, 'bootstrap admin created');
    return user;
  }

  async function ensureBootstrapAdmin() {
    const existing = await userRepository.findByEmail(config.bootstrapAdmin.email);
    if (existing) return existing;
    if ((await userRepository.count()) > 0) return null;
    return bootstrapAdmin();
  }

  return { login, refreshSession, logout, bootstrapAdmin: ensureBootstrapAdmin, publicUser };
}

export function createUserAdminService({ userRepository, auditService }) {
  async function list(query) {
    const { items, total } = await userRepository.list(query);
    return { items: items.map(publicUser), total };
  }

  async function create({ email, password, name, role }, ctx) {
    const normalizedEmail = String(email).trim().toLowerCase();
    if (await userRepository.findByEmail(normalizedEmail)) {
      throw errors.conflict('该邮箱已存在');
    }
    const issues = passwordPolicyIssues(password);
    if (issues.length > 0) throw errors.validation('口令不符合安全策略', issues);
    if (!Object.values(ROLES).includes(role)) throw errors.validation('角色不合法');

    const user = await userRepository.create({
      email: normalizedEmail,
      passwordHash: await hashPassword(password),
      name: name?.trim() || normalizedEmail.split('@')[0],
      role,
    });
    await auditService.record({
      actor: ctx.actor,
      action: 'user.create',
      resourceType: 'user',
      resourceId: user.id,
      requestId: ctx.requestId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { email: user.email, role: user.role },
    });
    return publicUser(user);
  }

  async function update(id, patch, ctx) {
    const user = await userRepository.findById(id);
    if (!user) throw errors.notFound('用户不存在');

    const nextRole = patch.role ?? user.role;
    const nextStatus = patch.status ?? user.status;
    if (!Object.values(ROLES).includes(nextRole)) throw errors.validation('角色不合法');

    const losesAdmin = user.role === 'admin' && (nextRole !== 'admin' || nextStatus !== 'active');
    if (losesAdmin && (await userRepository.countActiveAdmins()) <= 1) {
      throw errors.conflict('不能停用或降级最后一个管理员');
    }

    const updates = {};
    if (patch.name !== undefined) updates.name = patch.name;
    if (patch.role !== undefined) updates.role = patch.role;
    if (patch.status !== undefined) updates.status = patch.status;
    if (patch.password !== undefined) {
      const issues = passwordPolicyIssues(patch.password);
      if (issues.length > 0) throw errors.validation('口令不符合安全策略', issues);
      updates.passwordHash = await hashPassword(patch.password);
    }

    const updated = await userRepository.update(id, updates);
    await auditService.record({
      actor: ctx.actor,
      action: 'user.update',
      resourceType: 'user',
      resourceId: id,
      requestId: ctx.requestId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { changes: Object.keys(updates) },
    });
    return publicUser(updated);
  }

  return { list, create, update, publicUser };
}

export { publicUser };
