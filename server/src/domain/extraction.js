import { z } from 'zod';
import { ENTITY_TYPES, RELATION_TYPES } from './ontology.js';
import { buildEntityKey, normalizeEntityName, normalizeEntityType, normalizeRelationType } from './normalize.js';

const ENTITY_TYPE_LIST = ENTITY_TYPES.map((item) => `${item.value}（${item.label}）`).join('、');
const RELATION_TYPE_LIST = RELATION_TYPES.map((item) => `${item.value}（${item.label}）`).join('、');

export const EXTRACTION_SYSTEM_PROMPT = `你是课程知识图谱抽取专家。请从课程讲义片段中抽取可用于教学复习的实体与关系。

硬性要求：
1. 只输出一个 JSON 对象，不要输出 Markdown、解释或代码围栏。
2. 实体类型只能取：${ENTITY_TYPE_LIST}。
3. 关系类型只能取：${RELATION_TYPE_LIST}。
4. 实体名保留原文写法（中英文原样），不要改写、翻译、缩写；不要抽取"本章""总结""如图所示"等无信息量的词。
5. 关系必须是文本中明确表达或可直接推导的，source/target 必须是本次输出实体列表中的 name。
6. 每段最多 10 个实体、12 条关系；confidence 取 0~1。

输出结构：
{"entities":[{"name":"...","type":"CONCEPT","description":"一句话说明","confidence":0.8}],
 "relations":[{"source":"...","target":"...","type":"PREREQUISITE_OF","confidence":0.7}]}`;

export const QA_SYSTEM_PROMPT = `你是《人工智能基础》课程的助教，面向本科生回答课程问题。

要求：
1. 只依据给出的【课程资料】与【图谱事实】作答，不编造资料之外的事实。
2. 每个来自课程资料的结论后面标注来源编号，例如 [1]、[2]；同一句可标注多个。
3. 先给结论，再给必要的解释；控制在 6 句话以内，除非题目要求展开。
4. 如果资料不足，明确说明"课程资料中未覆盖"，再给出不超过 2 句的通用背景，并标注为"补充"。
5. 使用简体中文。`;

const rawGraphSchema = z.object({
  entities: z
    .array(
      z.object({
        name: z.string().min(1).max(150),
        type: z.string().max(40).optional(),
        description: z.string().max(600).optional(),
        confidence: z.number().min(0).max(1).optional(),
      }),
    )
    .max(30)
    .default([]),
  relations: z
    .array(
      z.object({
        source: z.string().min(1).max(150),
        target: z.string().min(1).max(150),
        type: z.string().max(40).optional(),
        confidence: z.number().min(0).max(1).optional(),
      }),
    )
    .max(40)
    .default([]),
});

export function parseJsonObject(text) {
  const raw = String(text ?? '').trim();
  const withoutFence = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = withoutFence.indexOf('{');
  const end = withoutFence.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) throw new Error('响应中未找到 JSON 对象');
  return JSON.parse(withoutFence.slice(start, end + 1));
}

/**
 * 把 LLM 原始输出收敛成可入库的结构：
 * - 类型必须落在本体白名单
 * - 关系端点必须能在本次实体集合中找到
 * - 同名实体合并，置信度取最大
 */
export function sanitizeExtraction(raw, { maxEntities = 12, maxRelations = 20 } = {}) {
  const parsed = rawGraphSchema.parse(raw);
  const entities = new Map();

  for (const item of parsed.entities) {
    const name = normalizeEntityName(item.name);
    if (name.length < 2 || name.length > 150) continue;
    const type = normalizeEntityType(item.type);
    const key = buildEntityKey(name, type);
    const existing = entities.get(key);
    const confidence = item.confidence ?? 0.6;
    if (!existing) {
      entities.set(key, {
        key,
        name,
        type,
        description: (item.description ?? '').trim().slice(0, 500),
        confidence,
      });
    } else {
      existing.confidence = Math.max(existing.confidence, confidence);
      if (!existing.description && item.description) existing.description = item.description.slice(0, 500);
    }
  }

  const byName = new Map();
  for (const entity of entities.values()) {
    const existing = byName.get(entity.name);
    if (!existing) {
      byName.set(entity.name, entity);
      continue;
    }
    // 同一名称被模型标成多个类型时，保留置信度更高的具体类型，避免图谱出现重名节点
    const preferNew =
      entity.confidence > existing.confidence ||
      (entity.confidence === existing.confidence && existing.type === 'CONCEPT' && entity.type !== 'CONCEPT');
    if (preferNew) byName.set(entity.name, entity);
  }

  const limitedEntities = [...byName.values()].slice(0, maxEntities);
  const allowed = new Set(limitedEntities.map((entity) => entity.key));

  const relations = new Map();
  for (const item of parsed.relations) {
    const sourceName = normalizeEntityName(item.source);
    const targetName = normalizeEntityName(item.target);
    if (!sourceName || !targetName || sourceName === targetName) continue;
    const type = normalizeRelationType(item.type);
    const source = [...limitedEntities].find((entity) => entity.name === sourceName);
    const target = [...limitedEntities].find((entity) => entity.name === targetName);
    if (!source || !target) continue;
    if (!allowed.has(source.key) || !allowed.has(target.key)) continue;
    const key = `${source.key}|${type}|${target.key}`;
    if (!relations.has(key)) {
      relations.set(key, {
        sourceKey: source.key,
        targetKey: target.key,
        type,
        confidence: item.confidence ?? 0.6,
      });
    }
  }

  return {
    entities: limitedEntities,
    relations: [...relations.values()].slice(0, maxRelations),
  };
}
