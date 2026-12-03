import { errors } from '../core/errors.js';
import { logger } from '../core/logger.js';
import { truncate } from '../utils/text.js';

export function createQaService({ retrievalService, qaRepository, llmProvider, auditService }) {
  async function history(userId, query) {
    return qaRepository.listForUser({ userId, ...query });
  }
  async function ask({ question, courseId = null, topK = 5, user, requestId, ip, userAgent }) {
    const started = Date.now();
    const retrieval = await retrievalService.search(question, { courseId, topK });

    const citations = retrieval.chunks.map((chunk, index) => ({
      index: index + 1,
      chunkId: chunk.id,
      courseId: chunk.courseId,
      courseTitle: chunk.courseTitle,
      document: chunk.documentFilename,
      page: chunk.pageNo,
      snippet: truncate(chunk.text, 180),
      score: chunk.score,
    }));

    let answer;
    let status = 'ok';
    try {
      answer = await llmProvider.answerQuestion(question, {
        chunks: retrieval.chunks,
        graphContext: retrieval.graphContext,
      });
      if (retrieval.chunks.length === 0) status = 'no_context';
    } catch (error) {
      status = 'error';
      logger.warn({ err: error, requestId }, 'qa provider call failed');
      await qaRepository.log({
        userId: user?.id,
        courseId,
        question,
        answer: null,
        citations,
        graphContext: retrieval.graphContext,
        latencyMs: Date.now() - started,
        status,
        provider: llmProvider.name,
        requestId,
      });
      throw errors.upstream('问答模型暂不可用，请稍后重试');
    }

    const latencyMs = Date.now() - started;
    await qaRepository.log({
      userId: user?.id,
      courseId,
      question,
      answer,
      citations,
      graphContext: retrieval.graphContext,
      latencyMs,
      status,
      provider: llmProvider.name,
      requestId,
    });

    await auditService.record({
      actor: user,
      action: 'qa.ask',
      resourceType: 'qa',
      requestId,
      ip,
      userAgent,
      metadata: { courseId, citations: citations.length, latencyMs, provider: llmProvider.name },
    });

    return {
      question,
      answer,
      citations,
      graphContext: retrieval.graphContext,
      matchedEntities: retrieval.matchedEntities,
      status,
      latencyMs,
      provider: llmProvider.name,
    };
  }

  return { ask, history };
}
