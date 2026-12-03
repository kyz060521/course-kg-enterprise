import { errors } from '../core/errors.js';
import { logger } from '../core/logger.js';
import { sanitizeExtraction } from '../domain/extraction.js';

const FLUSH_EVERY = 20;

export function createExtractionService({
  chunkRepository,
  entityRepository,
  relationRepository,
  chunkLinkRepository,
  courseRepository,
  importJobRepository,
  graphRepository,
  llmProvider,
  auditService,
}) {
  async function createJob({ courseId = null, actor, requestId, ip, userAgent }) {
    if (courseId) {
      const course = await courseRepository.getById(courseId);
      if (!course) throw errors.notFound('课程不存在');
    }
    const pending = await chunkRepository.countPendingExtraction(courseId);
    if (pending === 0) throw errors.conflict('没有待抽取的分块（可能已全部处理）');

    const job = await importJobRepository.create({
      type: 'extraction',
      courseId,
      createdBy: actor?.id,
      total: pending,
      payload: { courseId, provider: llmProvider.name },
    });

    await auditService.record({
      actor,
      action: 'extraction.create',
      resourceType: 'import_job',
      resourceId: job.id,
      requestId,
      ip,
      userAgent,
      metadata: { courseId, pending, provider: llmProvider.name },
    });
    return job;
  }

  async function runJob(job) {
    const courseId = job.payload?.courseId ?? null;
    const chunks = await chunkRepository.listPendingExtraction(courseId, 5000);
    if (chunks.length === 0) {
      return { status: 'succeeded', processed: 0, failed: 0, total: 0 };
    }

    const courseTitles = new Map();
    for (const chunk of chunks) {
      if (!courseTitles.has(chunk.courseId)) {
        const course = await courseRepository.getById(chunk.courseId);
        courseTitles.set(chunk.courseId, course?.title ?? '课程');
      }
    }

    let processed = 0;
    let failed = 0;
    const touchedEntities = new Map();
    const touchedRelations = new Map();
    const touchedLinks = new Map();

    async function flushGraph() {
      if (touchedEntities.size > 0) await graphRepository.projectEntities([...touchedEntities.values()]);
      if (touchedRelations.size > 0) await graphRepository.projectRelations([...touchedRelations.values()]);
      if (touchedLinks.size > 0) await graphRepository.linkMentions([...touchedLinks.values()]);
      touchedEntities.clear();
      touchedRelations.clear();
      touchedLinks.clear();
    }

    for (const [index, chunk] of chunks.entries()) {
      try {
        const raw = await llmProvider.extractKnowledge(chunk.text, {
          courseTitle: courseTitles.get(chunk.courseId),
        });
        const extraction = sanitizeExtraction(raw);

        if (extraction.entities.length > 0) {
          const entityRows = await entityRepository.upsertCandidates(
            extraction.entities.map((entity) => ({
              ...entity,
              courseIds: [chunk.courseId],
              source: llmProvider.name === 'mock' ? 'heuristic' : 'llm',
            })),
          );
          const byKey = new Map(entityRows.map((entity) => [entity.key, entity]));

          const relationRows = await relationRepository.upsertMany(
            extraction.relations
              .map((relation) => {
                const source = byKey.get(relation.sourceKey);
                const target = byKey.get(relation.targetKey);
                if (!source || !target) return null;
                return {
                  sourceEntityId: source.id,
                  targetEntityId: target.id,
                  type: relation.type,
                  confidence: relation.confidence,
                  courseIds: [chunk.courseId],
                  source: llmProvider.name === 'mock' ? 'heuristic' : 'llm',
                };
              })
              .filter(Boolean),
          );

          const links = extraction.entities
            .map((entity) => {
              const row = byKey.get(entity.key);
              if (!row) return null;
              return {
                chunkId: chunk.id,
                entityId: row.id,
                key: row.key,
                weight: entity.confidence,
                status: row.status,
              };
            })
            .filter(Boolean);

          await chunkLinkRepository.upsertMany(links);

          for (const entity of entityRows) touchedEntities.set(entity.key, entity);
          for (const relation of relationRows) touchedRelations.set(relation.id, relation);
          for (const link of links) touchedLinks.set(`${link.chunkId}|${link.entityId}`, link);
        }

        await chunkRepository.markExtracted([chunk.id], llmProvider.name);
        processed += 1;

        if ((index + 1) % FLUSH_EVERY === 0) {
          await flushGraph();
          await importJobRepository.updateProgress(job.id, { total: chunks.length, processed, failed });
        }
      } catch (error) {
        failed += 1;
        logger.warn({ err: error, chunkId: chunk.id, jobId: job.id }, 'chunk extraction failed');
      }
    }

    await flushGraph();
    await importJobRepository.updateProgress(job.id, {
      total: chunks.length,
      processed,
      failed,
    });

    const status = processed === 0 ? 'failed' : failed > 0 ? 'partial' : 'succeeded';
    logger.info(
      { jobId: job.id, courseId, total: chunks.length, processed, failed, provider: llmProvider.name },
      'knowledge extraction finished',
    );
    return { status, processed, failed, total: chunks.length };
  }

  return { createJob, runJob };
}
