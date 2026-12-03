import { errors } from '../core/errors.js';

/**
 * 以 zod schema 校验 params/query/body，并把解析结果放入 req.valid。
 * 业务层只读 req.valid，避免直接信任原始输入。
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const valid = {};
    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        const details = result.error.issues.map((issue) => ({
          path: issue.path.join('.') || part,
          message: issue.message,
          code: issue.code,
        }));
        return next(errors.validation('请求参数校验失败', details));
      }
      valid[part] = result.data;
    }
    req.valid = valid;
    next();
  };
}
