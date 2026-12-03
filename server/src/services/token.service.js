import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { randomToken, sha256, uuid } from '../utils/ids.js';
import { errors } from '../core/errors.js';

const ISSUER = 'course-kg-api';
const AUDIENCE = 'course-kg-web';

export function createTokenService({ userRepository, refreshTokenRepository }) {
  function signAccessToken(user) {
    return jwt.sign(
      {
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        typ: 'access',
      },
      config.auth.accessSecret,
      {
        expiresIn: config.auth.accessTtlSeconds,
        issuer: ISSUER,
        audience: AUDIENCE,
      },
    );
  }

  function verifyAccessToken(token) {
    const payload = jwt.verify(token, config.auth.accessSecret, {
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (payload.typ !== 'access') throw errors.unauthorized('令牌类型不合法');
    return payload;
  }

  async function issueRefreshToken(user, { familyId, ip, userAgent } = {}) {
    const secret = randomToken(48);
    const expiresAt = new Date(Date.now() + config.auth.refreshTtlDays * 24 * 60 * 60 * 1000);
    const row = await refreshTokenRepository.create({
      userId: user.id,
      familyId: familyId ?? uuid(),
      tokenHash: sha256(secret),
      expiresAt,
      userAgent,
      ip,
    });
    return {
      cookieValue: `${row.id}.${secret}`,
      expiresAt,
      familyId: row.familyId,
    };
  }

  function parseCookie(cookieValue) {
    if (typeof cookieValue !== 'string') return null;
    const separator = cookieValue.indexOf('.');
    if (separator <= 0) return null;
    const id = cookieValue.slice(0, separator);
    const secret = cookieValue.slice(separator + 1);
    if (!/^[0-9a-f-]{36}$/.test(id) || secret.length < 20) return null;
    return { id, secret };
  }

  async function rotateRefreshToken(cookieValue, { ip, userAgent } = {}) {
    const parsed = parseCookie(cookieValue);
    if (!parsed) throw errors.tokenRevoked('刷新令牌格式不合法');
    const row = await refreshTokenRepository.findById(parsed.id);
    if (!row) throw errors.tokenRevoked('刷新令牌不存在或已被回收');

    // 令牌重放检测：已撤销的令牌再次使用，立即回收整个令牌族
    if (row.revokedAt) {
      await refreshTokenRepository.revokeFamily(row.familyId);
      throw errors.tokenRevoked('检测到会话重放，已回收该会话');
    }

    if (new Date(row.expiresAt).getTime() <= Date.now()) {
      await refreshTokenRepository.revoke(row.id);
      throw errors.tokenRevoked('刷新令牌已过期');
    }

    if (sha256(parsed.secret) !== row.tokenHash) {
      await refreshTokenRepository.revokeFamily(row.familyId);
      throw errors.tokenRevoked('刷新令牌校验失败，已回收该会话');
    }

    const user = await userRepository.findById(row.userId);
    if (!user || user.status !== 'active') {
      await refreshTokenRepository.revokeFamily(row.familyId);
      throw errors.tokenRevoked('账号已停用');
    }

    await refreshTokenRepository.revoke(row.id);
    const next = await issueRefreshToken(user, { familyId: row.familyId, ip, userAgent });
    return { user, refresh: next };
  }

  async function revokeRefreshToken(cookieValue) {
    const parsed = parseCookie(cookieValue);
    if (!parsed) return;
    const row = await refreshTokenRepository.findById(parsed.id);
    if (!row) return;
    if (row.revokedAt) {
      await refreshTokenRepository.revokeFamily(row.familyId);
      return;
    }
    await refreshTokenRepository.revoke(row.id);
  }

  function cookieOptions(expiresAt) {
    return {
      httpOnly: true,
      secure: config.auth.cookieSecure,
      sameSite: 'lax',
      path: `${config.apiPrefix}/auth`,
      expires: expiresAt,
    };
  }

  const clearCookieOptions = {
    httpOnly: true,
    secure: config.auth.cookieSecure,
    sameSite: 'lax',
    path: `${config.apiPrefix}/auth`,
  };

  return {
    signAccessToken,
    verifyAccessToken,
    issueRefreshToken,
    rotateRefreshToken,
    revokeRefreshToken,
    cookieOptions,
    clearCookieOptions,
    accessTtlSeconds: config.auth.accessTtlSeconds,
    cookieName: config.auth.cookieName,
  };
}
