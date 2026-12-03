import bcrypt from 'bcryptjs';
import { config } from '../config/index.js';

export async function hashPassword(plain) {
  return bcrypt.hash(plain, config.auth.bcryptRounds);
}

export async function verifyPassword(plain, hash) {
  if (!hash) return false;
  return bcrypt.compare(plain, hash);
}

/**
 * 口令策略：至少 10 位，包含大写、小写、数字、符号中的三类。
 * 与登录接口分离，避免登录时把策略错误暴露成账号枚举信号。
 */
export function passwordPolicyIssues(password) {
  const value = String(password ?? '');
  const issues = [];
  if (value.length < 10) issues.push('长度至少 10 位');
  if (!/[a-z]/.test(value)) issues.push('缺少小写字母');
  if (!/[A-Z]/.test(value)) issues.push('缺少大写字母');
  if (!/[0-9]/.test(value)) issues.push('缺少数字');
  if (!/[^A-Za-z0-9]/.test(value)) issues.push('缺少符号');
  const categories = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length;
  if (value.length >= 10 && categories < 3) issues.push('至少包含三类字符');
  return issues;
}
