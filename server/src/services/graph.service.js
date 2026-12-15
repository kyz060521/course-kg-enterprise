import { errors } from '../core/errors.js';

export function createGraphService({ graphRepository, entityRepository, relationRepository, chunkLinkRepository, auditService, logger }) {
  function normalizeStatus(status) {
    if (!status || status === 'all') return null;
    if (!['pending', 'approved', 'rejected'].includes(status)) throw errors.validation('图谱状态筛选不合法');
    return status;
  }

  async function getGraph(query) {
    return graphRepository.getGraph({
      courseId: query.courseId || null,
      status: normalizeStatus(query.status),
      nodeTypes: query.nodeTypes ?? null,
      relationTypes: query.relationTypes ?? null,
      limit: Math.min(1000, Number(query.limit) || 300),
    });
  }

  async function search(q, limit = 10) {
    if (!q || q.trim().length < 1) return [];
    return graphRepository.searchConcepts(q.trim(), Math.min(30, limit));
  }

  async function neighbors(nodeId, depth = 1) {
    return graphRepository.neighbors(nodeId, depth);
  }

  async function stats() {
    const [pgEntities, pgRelations, pgLinks] = await Promise.all([
      entityRepository.countByStatus(),
      relationRepository.countByStatus(),
      chunkLinkRepository.count(),
    ]);
    let neo4j = null;
    try {
      neo4j = await graphRepository.stats();
    } catch (error) {
      logger.warn({ err: error }, 'neo4j stats unavailable');
    }
    return { postgres: { entities: pgEntities, relations: pgRelations, links: pgLinks }, neo4j };
  }

  /**
   * 以 PostgreSQL 为事实源重建 Neo4j 投影。可重复执行，用于图谱修复与灾备恢复。
   */
  async function rebuild(ctx) {
    const [entities, relations, links] = await Promise.all([
      entityRepository.listForProjection(),
      relationRepository.listForProjection(),
      chunkLinkRepository.listAll(),
    ]);
    await graphRepository.rebuild({ entities, relations, links });
    await auditService.record({
      actor: ctx.actor,
      action: 'graph.rebuild',
      resourceType: 'graph',
      requestId: ctx.requestId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { entities: entities.length, relations: relations.length, links: links.length },
    });
    return { entities: entities.length, relations: relations.length, links: links.length };
  }

  return { getGraph, search, neighbors, stats, rebuild };
}

export function createStatsService({
  courseRepository,
  chunkRepository,
  entityRepository,
  relationRepository,
  qaRepository,
  importJobRepository,
  userRepository,
  auditRepository,
  graphRepository,
  logger,
}) {
  async function dashboard() {
    const [
      courses,
      chunks,
      entities,
      relations,
      qaTotal,
      qaLast7d,
      avgLatency,
      users,
      imports,
      recentJobs,
      distribution,
      trend,
      auditTotal,
    ] = await Promise.all([
      courseRepository.count(),
      chunkRepository.count(),
      entityRepository.countByStatus(),
      relationRepository.countByStatus(),
      qaRepository.count(),
      qaRepository.countSince(7),
      qaRepository.avgLatency(),
      userRepository.count(),
      importJobRepository.stats(),
      importJobRepository.recent(5),
      courseRepository.distribution(),
      qaRepository.dailyTrend(14),
      auditRepository.count(),
    ]);

    let graph = null;
    try {
      graph = await graphRepository.stats();
    } catch (error) {
      logger.warn({ err: error }, 'graph stats unavailable in dashboard');
    }

    return {
      courses,
      chunks,
      entities,
      relations,
      qa: { total: qaTotal, last7d: qaLast7d, avgLatencyMs: Number(avgLatency.toFixed(1)) },
      users,
      auditTotal,
      imports,
      recentJobs,
      distribution,
      trend,
      graph,
    };
  }

  return { dashboard };
}

export function createHealthService({
  dbCheck,
  neo4jCheck,
  redisCheck = null,
  llmProvider,
  importJobRepository,
  graphRepository,
  logger,
}) {
  async function ready() {
    const checks = { database: false, neo4j: false };
    const tasks = [
      dbCheck().then(() => (checks.database = true)).catch((error) => logger.warn({ err: error }, 'db health failed')),
      neo4jCheck().then(() => (checks.neo4j = true)).catch((error) => logger.warn({ err: error }, 'neo4j health failed')),
    ];
    if (redisCheck) {
      // Redis 是可选加速层：只上报状态，不参与就绪判定
      checks.redis = false;
      tasks.push(
        redisCheck().then((ok) => (checks.redis = ok)).catch(() => (checks.redis = false)),
      );
    }
    await Promise.all(tasks);
    return { ok: checks.database && checks.neo4j, checks };
  }

  async function details() {
    const [health, llm, queued, graph] = await Promise.all([
      ready(),
      llmProvider.health(),
      importJobRepository.countQueued(),
      graphRepository.stats().catch(() => null),
    ]);
    return {
      status: health.ok ? 'ok' : 'degraded',
      checks: health.checks,
      llm,
      queuedJobs: queued,
      graph,
      uptimeSeconds: Math.round(process.uptime()),
      version: process.env.APP_VERSION ?? '1.0.0',
      node: process.version,
    };
  }

  return { ready, details };
}
