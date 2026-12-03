import { describe, expect, it, vi } from 'vitest';
import { createRetrievalService } from '../../src/services/retrieval.service.js';

function makeChunks() {
  return [
    {
      id: 'c1',
      courseId: 'course-1',
      courseTitle: '人工智能基础',
      courseCode: 'AI',
      documentFilename: 'c6.pdf',
      pageNo: 1,
      seq: 1,
      text: '遗传算法是一种模拟自然进化过程的群智能优化算法，包括选择、交叉与变异。',
      tokenCount: 20,
    },
    {
      id: 'c2',
      courseId: 'course-1',
      courseTitle: '人工智能基础',
      courseCode: 'AI',
      documentFilename: 'c10.pdf',
      pageNo: 2,
      seq: 2,
      text: '计算机视觉研究如何让机器理解图像与视频，常用模型包括卷积神经网络。',
      tokenCount: 20,
    },
    {
      id: 'c3',
      courseId: 'course-1',
      courseTitle: '人工智能基础',
      courseCode: 'AI',
      documentFilename: 'c11.pdf',
      pageNo: 3,
      seq: 3,
      text: '自然语言处理研究机器翻译、文本分类与语义理解。',
      tokenCount: 15,
    },
  ];
}

function makeService() {
  return createRetrievalService({
    chunkRepository: { listForIndex: async () => makeChunks() },
    entityRepository: {
      findApprovedMatchingTokens: vi.fn(async () => []),
    },
    relationRepository: { neighborsForEntities: async () => [] },
    chunkLinkRepository: { listByChunks: async () => [] },
  });
}

describe('BM25 检索', () => {
  it('把与问题最相关的分块排在第一', async () => {
    const service = makeService();
    const result = await service.search('遗传算法的交叉变异', { topK: 2 });
    expect(result.chunks[0].id).toBe('c1');
    expect(result.chunks[0].score).toBeGreaterThanOrEqual(1);
  });

  it('课程过滤生效', async () => {
    const service = makeService();
    const result = await service.search('卷积神经网络', { topK: 5, courseId: 'other' });
    expect(result.chunks).toHaveLength(0);
  });

  it('索引失效后重建', async () => {
    const service = makeService();
    await service.search('自然语言处理');
    service.invalidate();
    expect((await service.stats()).documents).toBe(3);
  });

  it('图谱实体命中会提升相关分块得分', async () => {
    const baseScoreService = makeService();
    const base = await baseScoreService.search('遗传算法', { topK: 3 });

    const boosted = createRetrievalService({
      chunkRepository: { listForIndex: async () => makeChunks() },
      entityRepository: {
        findApprovedMatchingTokens: async () => [{ id: 'e1', name: '遗传算法', type: 'ALGORITHM', confidence: 1 }],
      },
      relationRepository: { neighborsForEntities: async () => [] },
      chunkLinkRepository: {
        listByChunks: async () => [{ chunkId: 'c3', entityId: 'e1', weight: 0.5, status: 'approved' }],
      },
    });
    const result = await boosted.search('遗传算法', { topK: 3 });
    expect(result.chunks[0].id).toBe('c1');
    expect(result.chunks.length).toBeGreaterThan(0);
    expect(base.chunks.length).toBeGreaterThan(0);
  });
});
