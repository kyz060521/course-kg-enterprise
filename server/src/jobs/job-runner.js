import { logger } from '../core/logger.js';

const TERMINAL_STATUSES = new Set(['succeeded', 'partial', 'failed']);

/**
 * 数据库任务队列 worker。单进程内串行处理，多实例时由 PG 的 SKIP LOCKED 互斥。
 * 任务状态持久化在 import_jobs，进程重启后可恢复。
 */
export function createJobRunner({ importJobRepository, corpusImportService, extractionService, intervalMs = 2000 }) {
  let timer = null;
  let ticking = false;
  let stopped = true;

  async function dispatch(job) {
    if (job.type === 'corpus') return corpusImportService.runJob(job);
    if (job.type === 'extraction') return extractionService.runJob(job);
    throw new Error(`未知任务类型: ${job.type}`);
  }

  async function processJob(job) {
    const started = Date.now();
    try {
      const result = await dispatch(job);
      const status = TERMINAL_STATUSES.has(result.status) ? result.status : 'failed';
      await importJobRepository.finish(job.id, {
        status,
        processed: result.processed,
        failed: result.failed,
        total: result.total,
      });
      logger.info({ jobId: job.id, type: job.type, status, durationMs: Date.now() - started }, 'job finished');
    } catch (error) {
      logger.error({ err: error, jobId: job.id, type: job.type }, 'job failed');
      await importJobRepository.finish(job.id, {
        status: 'failed',
        error: String(error.message ?? error).slice(0, 1000),
      });
    }
  }

  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      const job = await importJobRepository.claimNext();
      if (job) await processJob(job);
    } catch (error) {
      logger.error({ err: error }, 'job worker tick failed');
    } finally {
      ticking = false;
    }
  }

  async function start() {
    if (!stopped) return;
    stopped = false;
    const recovered = await importJobRepository.recoverStale(15);
    if (recovered.length > 0) logger.warn({ count: recovered.length }, 'stale jobs requeued');
    timer = setInterval(() => {
      tick().catch((error) => logger.error({ err: error }, 'job tick error'));
    }, intervalMs);
    if (timer.unref) timer.unref();
    tick().catch((error) => logger.error({ err: error }, 'job initial tick error'));
    logger.info({ intervalMs }, 'job runner started');
  }

  async function stop() {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
  }

  function status() {
    return { running: !stopped, active: ticking };
  }

  return { start, stop, tick, processJob, status };
}
