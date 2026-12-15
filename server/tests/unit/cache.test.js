import { describe, expect, it } from 'vitest';
import { createCache } from '../../src/infra/cache.js';
import { createRetrievalService } from '../../src/services/retrieval.service.js';

function fakeRedis() {
  const store = new Map();
  return {
    enabled: true,
    store,
    client: {
      isReady: true,
      async get(key) {
        return store.has(key) ? store.get(key) : null;
      },
      async set(key, value) {
        store.set(key, value);
        return 'OK';
      },
      async incr(key) {
        const next = (Number(store.get(key)) || 0) + 1;
        store.set(key, String(next));
        return next;
      },
    },
  };
}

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
  ];
}

describe('缓存门面', () => {
  it('写入后能读回同一份 JSON', async () => {
    const cache = createCache({ redis: fakeRedis(), namespace: 't' });
    await cache.setJson(['search', '0', 'all', '5', 'abc'], { chunks: [1, 2] });
    expect(await cache.getJson(['search', '0', 'all', '5', 'abc'])).toEqual({ chunks: [1, 2] });
  });

  it('版本号递增后旧 key 不再被复用', async () => {
    const cache = createCache({ redis: fakeRedis(), namespace: 't' });
    expect(await cache.getVersion('retrieval')).toBe('0');
    await cache.bumpVersion('retrieval');
    expect(await cache.getVersion('retrieval')).toBe('1');
  });

  it('未配置 Redis 时全部按未命中处理', async () => {
    const cache = createCache({ redis: { enabled: false, client: null } });
    expect(cache.enabled).toBe(false);
    expect(await cache.getJson(['x'])).toBeNull();
    expect(await cache.setJson(['x'], { a: 1 })).toBe(false);
    expect(await cache.getVersion('retrieval')).toBe('0');
  });

  it('Redis 报错时读缓存降级为未命中，不抛错', async () => {
    const broken = {
      enabled: true,
      client: {
        isReady: true,
        async get() {
          throw new Error('connection reset');
        },
        async set() {
          throw new Error('connection reset');
        },
        async incr() {
          throw new Error('connection reset');
        },
      },
    };
    const cache = createCache({ redis: broken });
    await expect(cache.getJson(['x'])).resolves.toBeNull();
    await expect(cache.setJson(['x'], { a: 1 })).resolves.toBe(false);
    await expect(cache.bumpVersion('retrieval')).resolves.toBeNull();
  });
});

describe('检索缓存', () => {
  it('第二次相同问题直接命中缓存，不再访问仓储', async () => {
    const redis = fakeRedis();
    const cache = createCache({ redis, namespace: 't' });
    let listCalls = 0;
    const service = createRetrievalService({
      chunkRepository: {
        listForIndex: async () => {
          listCalls += 1;
          return makeChunks();
        },
      },
      entityRepository: { findApprovedMatchingTokens: async () => [] },
      relationRepository: { neighborsForEntities: async () => [] },
      chunkLinkRepository: { listByChunks: async () => [] },
      cache,
    });

    const first = await service.search('遗传算法', { topK: 1 });
    const second = await service.search('遗传算法', { topK: 1 });
    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(second.chunks[0].id).toBe(first.chunks[0].id);

    service.invalidate();
    const third = await service.search('遗传算法', { topK: 1 });
    expect(third.cached).toBe(false);
    expect(listCalls).toBeGreaterThanOrEqual(2);
  });
});

