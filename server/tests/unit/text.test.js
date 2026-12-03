import { describe, expect, it } from 'vitest';
import { tokenize, normalizeWhitespace, contentHash, truncate } from '../../src/utils/text.js';

describe('文本工具', () => {
  it('中文按二元组切分并保留英文词', () => {
    const tokens = tokenize('遗传算法 Genetic Algorithm');
    expect(tokens).toContain('遗传');
    expect(tokens).toContain('算法');
    expect(tokens).toContain('genetic');
    expect(tokens).toContain('algorithm');
  });

  it('过滤英文停用词与单字符噪声', () => {
    const tokens = tokenize('the of a 人工智能');
    expect(tokens).not.toContain('the');
    expect(tokens).not.toContain('of');
    expect(tokens).toContain('人工');
  });

  it('归一化空白与控制字符', () => {
    expect(normalizeWhitespace('  a\u0000 b\r\n\r\n\r\nc  ')).toBe('a b\n\nc');
  });

  it('相同文本得到稳定哈希，空白差异不影响', () => {
    expect(contentHash('人工智能   基础')).toBe(contentHash('人工智能 基础'));
  });

  it('截断保留省略号', () => {
    expect(truncate('一二三四五', 4)).toBe('一二三…');
  });
});
