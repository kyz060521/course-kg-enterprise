import { ENTITY_TYPE_VALUES, RELATION_TYPE_VALUES } from './ontology.js';
import { normalizeWhitespace } from '../utils/text.js';

/**
 * 实体名归一化：全半角统一、去零宽字符、压缩空白、保留中英文与数字。
 * key 由 type + 归一化名称组成，避免「规划（概念）」与「规划（方法）」被错误合并。
 */
export function normalizeEntityName(name) {
  return normalizeWhitespace(String(name ?? ''))
    .normalize('NFKC')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[“”"'‘’《》〈〉()（）【】[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildEntityKey(name, type) {
  const normalized = normalizeEntityName(name).toLowerCase();
  return `${String(type).toUpperCase()}:${normalized}`.slice(0, 200);
}

export function normalizeEntityType(type) {
  const value = String(type ?? '').toUpperCase().trim().replace(/\s+/g, '_');
  return ENTITY_TYPE_VALUES.has(value) ? value : 'CONCEPT';
}

export function normalizeRelationType(type) {
  const raw = String(type ?? '').toUpperCase().trim();
  const aliases = {
    'PART OF': 'PART_OF',
    'BELONGS_TO': 'PART_OF',
    'PREREQUISITE': 'PREREQUISITE_OF',
    'RELATED': 'RELATED_TO',
    'APPLY_TO': 'APPLIES_TO',
    'EVALUATED_BY': 'EVALUATED_BY',
    'CONTRAST': 'CONTRASTS_WITH',
  };
  const value = aliases[raw] ?? raw.replace(/\s+/g, '_');
  return RELATION_TYPE_VALUES.has(value) ? value : 'RELATED_TO';
}
