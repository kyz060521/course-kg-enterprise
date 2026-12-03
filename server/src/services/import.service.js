import { errors } from '../core/errors.js';

export function createImportService({ importJobRepository, auditService }) {
  return {
    async list(query) {
      return importJobRepository.list(query);
    },

    async get(id) {
      const job = await importJobRepository.getById(id);
      if (!job) throw errors.notFound('导入任务不存在');
      return job;
    },

    async retry(id, ctx) {
      const job = await importJobRepository.retry(id);
      if (!job) throw errors.conflict('只有已结束的任务可以重试');
      await auditService.record({
        actor: ctx.actor,
        action: 'import.retry',
        resourceType: 'import_job',
        resourceId: id,
        requestId: ctx.requestId,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
        metadata: { type: job.type },
      });
      return job;
    },
  };
}
