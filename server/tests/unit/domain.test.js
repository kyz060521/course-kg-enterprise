import { describe, expect, it } from 'vitest';
import {
  buildEntityKey,
  normalizeEntityName,
  normalizeEntityType,
  normalizeRelationType,
} from '../../src/domain/normalize.js';
import { sanitizeExtraction, parseJsonObject } from '../../src/domain/extraction.js';

describe('实体归一化', () => {
  it('清理引号与多余空白', () => {
    expect(normalizeEntityName(' “知识 图谱” ')).toBe('知识 图谱');
  });

  it('key 由类型和名称组成，不同类型不合并', () => {
    expect(buildEntityKey('规划', 'concept')).toBe('CONCEPT:规划');
    expect(buildEntityKey('规划', 'method')).toBe('METHOD:规划');
  });

  it('未知类型回落为 CONCEPT，未知关系回落为 RELATED_TO', () => {
    expect(normalizeEntityType('unknown')).toBe('CONCEPT');
    expect(normalizeRelationType('whatever')).toBe('RELATED_TO');
  });

  it('关系别名可归一化', () => {
    expect(normalizeRelationType('part of')).toBe('PART_OF');
    expect(normalizeRelationType('prerequisite of')).toBe('PREREQUISITE_OF');
  });
});

describe('抽取结果收敛', () => {
  it('可从代码围栏中解析 JSON', () => {
    expect(parseJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it('过滤未知实体类型、无效关系端点并合并同名实体', () => {
    const result = sanitizeExtraction({
      entities: [
        { name: '遗传算法', type: 'algorithm', description: '一种优化算法', confidence: 0.8 },
        { name: '遗传算法', type: 'unknown', confidence: 0.6 },
        { name: '群智能', type: 'CONCEPT' },
      ],
      relations: [
        { source: '遗传算法', target: '群智能', type: 'PART_OF' },
        { source: '遗传算法', target: '不存在', type: 'PART_OF' },
        { source: '遗传算法', target: '遗传算法', type: 'RELATED_TO' },
      ],
    });
    expect(result.entities).toHaveLength(2);
    expect(result.entities.find((entity) => entity.name === '遗传算法').type).toBe('ALGORITHM');
    expect(result.relations).toHaveLength(1);
    expect(result.relations[0]).toMatchObject({ type: 'PART_OF' });
  });

  it('空图也能安全通过', () => {
    expect(sanitizeExtraction({})).toEqual({ entities: [], relations: [] });
  });
});
