import { errors } from '../core/errors.js';
import { logger } from '../core/logger.js';
import { uuid } from '../utils/ids.js';
import { buildChunks, parseCorpusBuffer, slugifyCourseCode } from './corpus-parser.js';
import { persistStagedCorpus, readStagedCorpus, removeStagedCorpus } from './storage.service.js';

export function createCorpusImportService({
  courseRepository,
  chunkRepository,
  importJobRepository,
  graphRepository,
  auditService,
  onCatalogChanged,
}) {
  async function createJob({ buffer, originalName, courseTitle, courseCode, courseDescription, actor, requestId, ip, userAgent }) {
    const parsed = parseCorpusBuffer(buffer, originalName);
    const chunks = buildChunks(parsed.documents);
    if (chunks.length === 0) throw errors.validation('语料中没有长度足够的文本片段');

    const stagedFile = `${uuid()}.json`;
    await persistStagedCorpus(stagedFile.replace(/\.json$/, ''), parsed.documents);

    const job = await importJobRepository.create({
      type: 'corpus',
      createdBy: actor?.id,
      total: chunks.length,
      payload: {
        stagedFile,
        originalName,
        courseTitle: courseTitle?.trim() || null,
        courseCode: courseCode?.trim() || null,
        courseDescription: courseDescription?.trim() || null,
      },
    });

    await auditService.record({
      actor,
      action: 'import.corpus.create',
      resourceType: 'import_job',
      resourceId: job.id,
      requestId,
      ip,
      userAgent,
      metadata: { originalName, documents: parsed.documents.length, chunks: chunks.length },
    });

    return job;
  }

  async function runJob(job) {
    const { stagedFile, originalName, courseTitle, courseCode, courseDescription } = job.payload ?? {};
    if (!stagedFile) throw errors.validation('导入任务缺少暂存文件');

    const started = Date.now();
    const staged = await readStagedCorpus(stagedFile);
    const documents = staged.documents ?? [];
    const chunks = buildChunks(documents);
    if (chunks.length === 0) throw errors.validation('暂存语料中没有有效分块');

    const title = courseTitle || documents[0]?.title || '导入课程';
    const code = courseCode || slugifyCourseCode(title);

    let course = await courseRepository.findByCode(code);
    if (!course) {
      course = await courseRepository.create({
        code,
        title,
        description: courseDescription,
        sourceFilename: originalName ?? documents[0]?.filename,
        createdBy: job.createdBy,
      });
    }

    await graphRepository.syncCourse(course);

    const perDocument = new Map();
    for (const chunk of chunks) {
      const list = perDocument.get(chunk.documentFilename) ?? [];
      list.push(chunk);
      perDocument.set(chunk.documentFilename, list);
    }

    let processed = 0;
    let failed = 0;
    for (const [filename, docChunks] of perDocument) {
      try {
        await chunkRepository.bulkInsert(course.id, docChunks);
        processed += docChunks.length;
        await importJobRepository.updateProgress(job.id, {
          total: chunks.length,
          processed,
          failed,
        });
      } catch (error) {
        failed += docChunks.length;
        logger.error({ err: error, filename, jobId: job.id }, 'document import failed');
      }
    }

    const allChunks = await chunkRepository.listByCourseAll(course.id);
    await graphRepository.syncChunks(course, allChunks);
    if (onCatalogChanged) onCatalogChanged();

    await removeStagedCorpus(stagedFile);

    const status = failed > 0 ? (processed > 0 ? 'partial' : 'failed') : 'succeeded';
    logger.info(
      { jobId: job.id, courseId: course.id, chunks: chunks.length, processed, failed, durationMs: Date.now() - started },
      'corpus import finished',
    );
    return { status, processed, failed, total: chunks.length, courseId: course.id };
  }

  return { createJob, runJob };
}

export function createCourseService({ courseRepository, chunkRepository, auditService }) {
  return {
    async list(query) {
      return courseRepository.list(query);
    },

    async get(id) {
      const course = await courseRepository.getById(id);
      if (!course) throw errors.notFound('课程不存在');
      return course;
    },

    async listChunks(courseId, query) {
      const course = await courseRepository.getById(courseId);
      if (!course) throw errors.notFound('课程不存在');
      return chunkRepository.listByCourse({ courseId, ...query });
    },

    async create({ code, title, description, actor, requestId, ip, userAgent }) {
      if (await courseRepository.findByCode(code)) throw errors.conflict('课程编码已存在');
      const course = await courseRepository.create({
        code,
        title,
        description,
        createdBy: actor?.id,
      });
      await auditService.record({
        actor,
        action: 'course.create',
        resourceType: 'course',
        resourceId: course.id,
        requestId,
        ip,
        userAgent,
        metadata: { code, title },
      });
      return course;
    },

    async update(id, patch, { actor, requestId, ip, userAgent }) {
      const course = await courseRepository.getById(id);
      if (!course) throw errors.notFound('课程不存在');
      if (patch.code && patch.code !== course.code && (await courseRepository.findByCode(patch.code))) {
        throw errors.conflict('课程编码已存在');
      }
      const updated = await courseRepository.update(id, patch);
      await auditService.record({
        actor,
        action: 'course.update',
        resourceType: 'course',
        resourceId: id,
        requestId,
        ip,
        userAgent,
        metadata: { changes: Object.keys(patch) },
      });
      return updated;
    },

    async remove(id, { actor, requestId, ip, userAgent }) {
      const course = await courseRepository.getById(id);
      if (!course) throw errors.notFound('课程不存在');
      if (course.chunkCount > 0) {
        throw errors.conflict('课程下仍有分块，企业版禁止直接删除；请走数据治理流程归档');
      }
      await courseRepository.remove(id);
      await auditService.record({
        actor,
        action: 'course.delete',
        resourceType: 'course',
        resourceId: id,
        requestId,
        ip,
        userAgent,
        metadata: { code: course.code, title: course.title },
      });
    },
  };
}
