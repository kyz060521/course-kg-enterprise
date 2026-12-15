import { config } from './config/index.js';
import { logger } from './core/logger.js';
import { db } from './db/knex.js';
import { createUserRepository } from './repositories/postgres/users.repo.js';
import { createRefreshTokenRepository } from './repositories/postgres/refresh-tokens.repo.js';
import { createCourseRepository } from './repositories/postgres/courses.repo.js';
import { createChunkRepository } from './repositories/postgres/chunks.repo.js';
import { createEntityRepository } from './repositories/postgres/entities.repo.js';
import { createRelationRepository } from './repositories/postgres/relations.repo.js';
import { createChunkLinkRepository } from './repositories/postgres/chunk-links.repo.js';
import { createImportJobRepository } from './repositories/postgres/import-jobs.repo.js';
import { createQaRepository } from './repositories/postgres/qa.repo.js';
import { createAuditRepository } from './repositories/postgres/audit.repo.js';
import { createGraphRepository } from './repositories/neo4j/graph.repo.js';
import { createAuditService } from './services/audit.service.js';
import { createTokenService } from './services/token.service.js';
import { createAuthService, createUserAdminService } from './services/auth.service.js';
import { createCorpusImportService, createCourseService } from './services/corpus-import.service.js';
import { createExtractionService } from './services/extraction.service.js';
import { createRetrievalService } from './services/retrieval.service.js';
import { createQaService } from './services/qa.service.js';
import { createKnowledgeService } from './services/knowledge.service.js';
import { createGraphService, createStatsService, createHealthService } from './services/graph.service.js';
import { createImportService } from './services/import.service.js';
import { createLlmProvider } from './providers/llm/index.js';
import { createJobRunner } from './jobs/job-runner.js';
import { checkDbHealth } from './db/knex.js';
import { checkNeo4jHealth } from './db/neo4j.js';
import { createRedis } from './infra/redis.js';
import { createCache } from './infra/cache.js';
import { RedisRateLimitStore } from './infra/rate-limit-store.js';
import { createLimiters } from './middleware/rate-limit.js';

export function buildContainer() {
  const redis = createRedis({ url: config.redis.url, logger });
  const cache = createCache({
    redis,
    namespace: 'kg',
    defaultTtlSeconds: config.cache.searchTtlSeconds,
    logger,
  });
  const limiters = createLimiters({
    store: redis.enabled ? new RedisRateLimitStore({ client: redis.client }) : null,
  });

  const repositories = {
    users: createUserRepository(db),
    refreshTokens: createRefreshTokenRepository(db),
    courses: createCourseRepository(db),
    chunks: createChunkRepository(db),
    entities: createEntityRepository(db),
    relations: createRelationRepository(db),
    chunkLinks: createChunkLinkRepository(db),
    importJobs: createImportJobRepository(db),
    qa: createQaRepository(db),
    audit: createAuditRepository(db),
    graph: createGraphRepository(),
  };

  const llmProvider = createLlmProvider(config.llm);
  const auditService = createAuditService({ auditRepository: repositories.audit });
  const tokenService = createTokenService({
    userRepository: repositories.users,
    refreshTokenRepository: repositories.refreshTokens,
  });
  const authService = createAuthService({
    userRepository: repositories.users,
    tokenService,
    auditService,
  });
  const userAdminService = createUserAdminService({
    userRepository: repositories.users,
    auditService,
  });

  const retrievalService = createRetrievalService({
    chunkRepository: repositories.chunks,
    entityRepository: repositories.entities,
    relationRepository: repositories.relations,
    chunkLinkRepository: repositories.chunkLinks,
    cache,
  });

  const corpusImportService = createCorpusImportService({
    courseRepository: repositories.courses,
    chunkRepository: repositories.chunks,
    importJobRepository: repositories.importJobs,
    graphRepository: repositories.graph,
    auditService,
    onCatalogChanged: () => retrievalService.invalidate(),
  });

  const extractionService = createExtractionService({
    chunkRepository: repositories.chunks,
    entityRepository: repositories.entities,
    relationRepository: repositories.relations,
    chunkLinkRepository: repositories.chunkLinks,
    courseRepository: repositories.courses,
    importJobRepository: repositories.importJobs,
    graphRepository: repositories.graph,
    llmProvider,
    auditService,
  });

  const qaService = createQaService({
    retrievalService,
    qaRepository: repositories.qa,
    llmProvider,
    auditService,
  });

  const courseService = createCourseService({
    courseRepository: repositories.courses,
    chunkRepository: repositories.chunks,
    auditService,
  });

  const knowledgeService = createKnowledgeService({
    entityRepository: repositories.entities,
    relationRepository: repositories.relations,
    chunkLinkRepository: repositories.chunkLinks,
    graphRepository: repositories.graph,
    auditService,
  });

  const graphService = createGraphService({
    graphRepository: repositories.graph,
    entityRepository: repositories.entities,
    relationRepository: repositories.relations,
    chunkLinkRepository: repositories.chunkLinks,
    auditService,
    logger,
  });

  const statsService = createStatsService({
    courseRepository: repositories.courses,
    chunkRepository: repositories.chunks,
    entityRepository: repositories.entities,
    relationRepository: repositories.relations,
    qaRepository: repositories.qa,
    importJobRepository: repositories.importJobs,
    userRepository: repositories.users,
    auditRepository: repositories.audit,
    graphRepository: repositories.graph,
    logger,
  });

  const healthService = createHealthService({
    dbCheck: checkDbHealth,
    neo4jCheck: checkNeo4jHealth,
    redisCheck: redis.enabled ? () => redis.ping() : null,
    llmProvider,
    importJobRepository: repositories.importJobs,
    graphRepository: repositories.graph,
    logger,
  });

  const importService = createImportService({
    importJobRepository: repositories.importJobs,
    auditService,
  });

  const jobRunner = createJobRunner({
    importJobRepository: repositories.importJobs,
    corpusImportService,
    extractionService,
    intervalMs: config.jobs.pollIntervalMs,
  });

  return {
    config,
    db,
    redis,
    cache,
    limiters,
    repositories,
    llmProvider,
    services: {
      auditService,
      tokenService,
      authService,
      userAdminService,
      corpusImportService,
      extractionService,
      retrievalService,
      qaService,
      courseService,
      knowledgeService,
      graphService,
      statsService,
      healthService,
      importService,
      jobRunner,
    },
  };
}
