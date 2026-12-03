import { logger } from '../core/logger.js';

export function createAuditService({ auditRepository }) {
  return {
    async record({ actor = null, action, resourceType, resourceId = null, requestId = null, ip = null, userAgent = null, metadata = {} }) {
      try {
        await auditRepository.record({
          actor,
          action,
          resourceType,
          resourceId,
          requestId,
          ip,
          userAgent,
          metadata,
        });
      } catch (error) {
        // 审计写入失败不能阻断业务，但必须留下错误日志供告警
        logger.error({ err: error, action, resourceType, resourceId }, 'audit write failed');
      }
    },
  };
}
