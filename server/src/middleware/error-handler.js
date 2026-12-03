import { ZodError } from 'zod';
import { AppError, errors } from '../core/errors.js';

function normalize(req, error) {
  if (error instanceof AppError) return error;

  if (error instanceof ZodError) {
    return errors.validation(
      '请求参数校验失败',
      error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
  }

  if (error?.type === 'entity.too.large') {
    return errors.tooLarge('请求体超过大小限制');
  }

  if (error?.name === 'MulterError') {
    if (error.code === 'LIMIT_FILE_SIZE') return errors.tooLarge('上传文件超过大小限制');
    return errors.validation(`上传失败：${error.message}`);
  }

  if (error?.name === 'SyntaxError' && 'body' in error) {
    return errors.validation('请求体不是合法的 JSON');
  }

  return null;
}

export function notFound(req, _res, next) {
  next(new AppError('ROUTE_NOT_FOUND', { message: `接口不存在：${req.method} ${req.path}` }));
}

export function errorHandler(err, req, res, _next) {
  const known = normalize(req, err);

  if (known) {
    if (known.status >= 500) {
      req.log.error({ err, code: known.code }, 'known server error');
    } else if (known.status !== 401) {
      req.log.warn({ code: known.code, status: known.status }, 'request error');
    }
    req.log.debug({ code: known.code, details: known.details }, 'error details');
    res
      .status(known.status)
      .type('application/problem+json')
      .json({
        type: `https://errors.course-kg.local/${known.code.toLowerCase()}`,
        title: known.title,
        status: known.status,
        detail: known.message,
        code: known.code,
        instance: req.originalUrl,
        requestId: req.id,
        ...(known.details ? { errors: known.details } : {}),
      });
    return;
  }

  req.log.error({ err }, 'unhandled exception');
  res
    .status(500)
    .type('application/problem+json')
    .json({
      type: 'https://errors.course-kg.local/internal_error',
      title: '服务内部错误',
      status: 500,
      detail: '服务暂时不可用，请稍后重试',
      code: 'INTERNAL_ERROR',
      instance: req.originalUrl,
      requestId: req.id,
    });
}
