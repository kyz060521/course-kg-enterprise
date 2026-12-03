/**
 * 统一错误码目录。状态码与错误码一一对应，API 只返回本目录内的 code，
 * 避免把底层实现（SQL、Neo4j、第三方）细节泄露给调用方。
 */
export const ERROR_CATALOG = Object.freeze({
  VALIDATION_ERROR: { status: 400, title: '请求参数不合法' },
  AUTHENTICATION_REQUIRED: { status: 401, title: '未登录或登录已过期' },
  INVALID_CREDENTIALS: { status: 401, title: '账号或密码错误' },
  TOKEN_REVOKED: { status: 401, title: '会话已失效，请重新登录' },
  FORBIDDEN: { status: 403, title: '无权执行该操作' },
  RESOURCE_NOT_FOUND: { status: 404, title: '资源不存在' },
  ROUTE_NOT_FOUND: { status: 404, title: '接口不存在' },
  CONFLICT: { status: 409, title: '资源状态冲突' },
  PAYLOAD_TOO_LARGE: { status: 413, title: '请求体超过大小限制' },
  RATE_LIMITED: { status: 429, title: '请求过于频繁，请稍后再试' },
  INTERNAL_ERROR: { status: 500, title: '服务内部错误' },
  UPSTREAM_UNAVAILABLE: { status: 503, title: '上游依赖暂不可用' },
  SERVICE_DEGRADED: { status: 503, title: '服务降级中' },
});

export class AppError extends Error {
  /**
   * @param {keyof typeof ERROR_CATALOG} code
   * @param {object} [options]
   * @param {string} [options.message] 面向调用方的安全描述
   * @param {unknown} [options.details] 附加字段（仅安全内容）
   * @param {Error} [options.cause] 内部原因，仅进日志
   */
  constructor(code, { message, details, cause } = {}) {
    const entry = ERROR_CATALOG[code] ?? ERROR_CATALOG.INTERNAL_ERROR;
    super(message ?? entry.title, { cause });
    this.name = 'AppError';
    this.code = code in ERROR_CATALOG ? code : 'INTERNAL_ERROR';
    this.status = entry.status;
    this.title = entry.title;
    this.details = details;
  }
}

export const errors = {
  validation: (message = '请求参数不合法', details) => new AppError('VALIDATION_ERROR', { message, details }),
  unauthorized: (message) => new AppError('AUTHENTICATION_REQUIRED', { message }),
  invalidCredentials: (message = '账号或密码错误') => new AppError('INVALID_CREDENTIALS', { message }),
  tokenRevoked: (message) => new AppError('TOKEN_REVOKED', { message }),
  forbidden: (message) => new AppError('FORBIDDEN', { message }),
  notFound: (message) => new AppError('RESOURCE_NOT_FOUND', { message }),
  conflict: (message, details) => new AppError('CONFLICT', { message, details }),
  rateLimited: (message) => new AppError('RATE_LIMITED', { message }),
  internal: (cause, message) => new AppError('INTERNAL_ERROR', { message, cause }),
  upstream: (message = '上游依赖暂不可用') => new AppError('UPSTREAM_UNAVAILABLE', { message }),
  tooLarge: (message) => new AppError('PAYLOAD_TOO_LARGE', { message }),
};
