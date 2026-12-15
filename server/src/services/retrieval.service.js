import { tokenize } from '../utils/text.js';

const K1 = 1.5;
const B = 0.75;

function buildBm25(chunks) {
  const postings = new Map();
  const docFreq = new Map();
  const docs = new Map();
  let totalLength = 0;

  for (const chunk of chunks) {
    const tokens = tokenize(`${chunk.text} ${chunk.documentFilename} ${chunk.courseTitle}`);
    const tf = new Map();
    for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1);
    for (const token of tf.keys()) docFreq.set(token, (docFreq.get(token) ?? 0) + 1);
    const length = tokens.length;
    totalLength += length;
    docs.set(chunk.id, { ...chunk, length });
    for (const [token, count] of tf) {
      if (!postings.has(token)) postings.set(token, []);
      postings.get(token).push({ id: chunk.id, tf: count });
    }
  }

  return {
    N: docs.size,
    avgdl: docs.size > 0 ? totalLength / docs.size : 1,
    postings,
    docFreq,
    docs,
    builtAt: Date.now(),
  };
}

function idf(term, index) {
  const df = index.docFreq.get(term) ?? 0;
  return Math.log(1 + (index.N - df + 0.5) / (df + 0.5));
}

export function createRetrievalService({
  chunkRepository,
  entityRepository,
  relationRepository,
  chunkLinkRepository,
  cache = null,
}) {
  let index = null;
  let building = null;

  async function ensureIndex() {
    if (index) return index;
    if (building) return building;
    building = (async () => {
      const chunks = await chunkRepository.listForIndex();
      index = buildBm25(chunks);
      return index;
    })().finally(() => {
      building = null;
    });
    return building;
  }

  function invalidate() {
    index = null;
    // 多实例共享：版本号一变，所有实例的检索缓存同时失效
    if (cache?.enabled) void cache.bumpVersion('retrieval');
  }

  async function graphContextFor(questionTokens, chunks) {
    const matched = await entityRepository.findApprovedMatchingTokens(questionTokens, 10);
    let entityIds = matched.map((entity) => entity.id);

    if (entityIds.length === 0 && chunks.length > 0) {
      const links = await chunkLinkRepository.listByChunks(chunks.slice(0, 3).map((chunk) => chunk.id));
      entityIds = links
        .filter((link) => link.status === 'approved')
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 6)
        .map((link) => link.entityId);
    }

    const facts = await relationRepository.neighborsForEntities(entityIds.slice(0, 8), 24);
    return { matchedEntities: matched, graphContext: facts };
  }

  async function search(question, { courseId = null, topK = 5 } = {}) {
    const useCache = Boolean(cache?.enabled);
    let cacheKey = null;
    if (useCache) {
      const version = await cache.getVersion('retrieval');
      cacheKey = ['search', version, courseId ?? 'all', String(topK), cache.hash(question.trim())];
      const hit = await cache.getJson(cacheKey);
      if (hit) return { ...hit, cached: true };
    }

    const result = await searchUncached(question, { courseId, topK });

    if (cacheKey) await cache.setJson(cacheKey, result);
    return { ...result, cached: false };
  }

  async function searchUncached(question, { courseId = null, topK = 5 } = {}) {
    const current = await ensureIndex();
    const queryTokens = [...new Set(tokenize(question))].slice(0, 24);
    if (queryTokens.length === 0 || current.N === 0) {
      return { chunks: [], matchedEntities: [], graphContext: [], indexSize: current.N };
    }

    const scores = new Map();
    for (const term of queryTokens) {
      const entries = current.postings.get(term);
      if (!entries) continue;
      const weight = idf(term, current);
      const normBase = K1 * (1 - B);
      for (const entry of entries) {
        const doc = current.docs.get(entry.id);
        if (!doc) continue;
        if (courseId && doc.courseId !== courseId) continue;
        const norm = normBase + (K1 * B * (doc.length || 1)) / (current.avgdl || 1);
        const contribution = weight * ((entry.tf * (K1 + 1)) / (entry.tf + norm));
        scores.set(entry.id, (scores.get(entry.id) ?? 0) + contribution);
      }
    }

    // 图谱增强：命中已审核实体的分块获得加权，弥补中文分词导致的词面失配
    const matched = await entityRepository.findApprovedMatchingTokens(queryTokens, 10);
    if (matched.length > 0) {
      const links = await chunkLinkRepository.listByChunks(
        [...scores.keys()].slice(0, 200),
      );
      const currentMax = Math.max(...scores.values(), 0.001);
      for (const link of links) {
        if (!scores.has(link.chunkId)) continue;
        const doc = current.docs.get(link.chunkId);
        if (!doc || (courseId && doc.courseId !== courseId)) continue;
        const entityBoost = matched.some((entity) => entity.id === link.entityId) ? 0.35 : 0;
        if (entityBoost > 0) scores.set(link.chunkId, scores.get(link.chunkId) + currentMax * entityBoost * link.weight);
      }
    }

    const ranked = [...scores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, topK)
      .map(([id, score]) => ({ ...current.docs.get(id), score }));

    const maxScore = ranked[0]?.score ?? 1;
    const chunks = ranked.map((chunk) => ({ ...chunk, score: Number((chunk.score / maxScore).toFixed(4)) }));

    const context = await graphContextFor(queryTokens, chunks);
    return { chunks, ...context, indexSize: current.N };
  }

  async function stats() {
    const current = await ensureIndex();
    return { documents: current.N, terms: current.docFreq.size, builtAt: new Date(current.builtAt).toISOString() };
  }

  return { search, invalidate, stats, ensureIndex };
}
