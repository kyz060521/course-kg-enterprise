import { describe, expect, it } from 'vitest';
import { passwordPolicyIssues } from '../../src/utils/password.js';

describe('口令策略', () => {
  it('长度不足会被拒绝', () => {
    expect(passwordPolicyIssues('Ab1!')).toContain('长度至少 10 位');
  });

  it('缺少字符类别会被拒绝', () => {
    expect(passwordPolicyIssues('abcdefghij')).toContain('缺少大写字母');
    expect(passwordPolicyIssues('ABCDEFGHIJ')).toContain('缺少小写字母');
    expect(passwordPolicyIssues('Abcdefghij')).toContain('缺少数字');
    expect(passwordPolicyIssues('Abcdef1234')).toContain('缺少符号');
  });

  it('合规口令通过', () => {
    expect(passwordPolicyIssues('Course@2026')).toEqual([]);
  });
});
