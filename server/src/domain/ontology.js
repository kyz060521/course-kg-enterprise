export const ENTITY_TYPES = Object.freeze([
  { value: 'CONCEPT', label: '概念', color: '#3457D5' },
  { value: 'CHAPTER', label: '章节', color: '#7C3AED' },
  { value: 'METHOD', label: '方法', color: '#0F766E' },
  { value: 'ALGORITHM', label: '算法', color: '#0E7490' },
  { value: 'MODEL', label: '模型', color: '#B45309' },
  { value: 'TECHNOLOGY', label: '技术', color: '#4D7C0F' },
  { value: 'TASK', label: '任务', color: '#BE123C' },
  { value: 'APPLICATION', label: '应用', color: '#9333EA' },
  { value: 'METRIC', label: '指标', color: '#475569' },
  { value: 'DATASET', label: '数据集', color: '#0369A1' },
  { value: 'PERSON', label: '人物', color: '#A16207' },
]);

export const RELATION_TYPES = Object.freeze([
  { value: 'PART_OF', label: '属于', color: '#64748B' },
  { value: 'PREREQUISITE_OF', label: '先修', color: '#3457D5' },
  { value: 'RELATED_TO', label: '相关', color: '#0F766E' },
  { value: 'APPLIES_TO', label: '应用于', color: '#9333EA' },
  { value: 'USES', label: '使用', color: '#B45309' },
  { value: 'EVALUATED_BY', label: '评估方式', color: '#475569' },
  { value: 'CONTRASTS_WITH', label: '对比', color: '#BE123C' },
]);

export const ENTITY_TYPE_VALUES = new Set(ENTITY_TYPES.map((item) => item.value));
export const RELATION_TYPE_VALUES = new Set(RELATION_TYPES.map((item) => item.value));

export const ONTOLOGY = Object.freeze({
  entityTypes: ENTITY_TYPES,
  relationTypes: RELATION_TYPES,
});

export function entityTypeLabel(type) {
  return ENTITY_TYPES.find((item) => item.value === type)?.label ?? type;
}

export function relationTypeLabel(type) {
  return RELATION_TYPES.find((item) => item.value === type)?.label ?? type;
}

export function entityTypeColor(type) {
  return ENTITY_TYPES.find((item) => item.value === type)?.color ?? '#64748B';
}
