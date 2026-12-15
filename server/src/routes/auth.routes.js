import { Router } from 'express';
import { authLimiter } from '../middleware/rate-limit.js';
import { validate } from '../middleware/validate.js';
import { loginBody } from '../schemas/auth.js';
import { errors } from '../core/errors.js';

export function authRoutes({ authService, tokenService, auth, limiters = {} }) {
  const router = Router();
  const loginLimiter = limiters.authLimiter ?? authLimiter;

  router.post('/login', loginLimiter, validate({ body: loginBody }), async (req, res) => {
    const result = await authService.login({
      ...req.valid.body,
      ip: req.ip,
      userAgent: req.get('user-agent') ?? '',
      requestId: req.id,
    });
    res.cookie(tokenService.cookieName, result.refresh.cookieValue, tokenService.cookieOptions(result.refresh.expiresAt));
    res.json({
      user: result.user,
      accessToken: result.accessToken,
      accessExpiresIn: result.accessExpiresIn,
    });
  });

  router.post('/refresh', async (req, res) => {
    const cookieValue = req.cookies?.[tokenService.cookieName];
    if (!cookieValue) throw errors.unauthorized('缺少刷新令牌');
    const result = await authService.refreshSession(cookieValue, {
      ip: req.ip,
      userAgent: req.get('user-agent') ?? '',
    });
    res.cookie(tokenService.cookieName, result.refresh.cookieValue, tokenService.cookieOptions(result.refresh.expiresAt));
    res.json({
      user: result.user,
      accessToken: result.accessToken,
      accessExpiresIn: result.accessExpiresIn,
    });
  });

  router.post('/logout', auth.optionalAuth, async (req, res) => {
    await authService.logout(req.cookies?.[tokenService.cookieName]);
    res.clearCookie(tokenService.cookieName, tokenService.clearCookieOptions);
    res.json({ success: true });
  });

  router.get('/me', auth.authenticate, async (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
