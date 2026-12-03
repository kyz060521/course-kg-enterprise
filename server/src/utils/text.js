import crypto from 'node:crypto';

const LATIN_STOPWORDS = new Set(
  'a an and are as at be been by can could do does for from had has have how i if in into is it its may of on or our that the their then there these this to was were what when where which who why will with you your'.split(
    ' ',
  ),
);

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff]/;

export function normalizeWhitespace(text) {
  return String(text ?? '')
    .replaceAll('\u0000', '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * 中文按二元组切分、英文按词切分，兼顾召回与 BM25 词频统计的稳定性。
 * 不使用第三方分词器，避免部署时引入词典与模型体积。
 */
export function tokenize(text) {
  const normalized = normalizeWhitespace(text).toLowerCase().normalize('NFKC');
  const tokens = [];

  for (const match of normalized.matchAll(/[a-z0-9][a-z0-9+#._-]{0,30}/g)) {
    const word = match[0].replace(/[._-]+$/g, '');
    if (word.length > 1 && !LATIN_STOPWORDS.has(word)) tokens.push(word);
  }

  for (const match of normalized.matchAll(/[\u3400-\u4dbf\u4e00-\u9fff]+/g)) {
    const run = match[0];
    if (run.length === 1) {
      tokens.push(run);
      continue;
    }
    for (let i = 0; i < run.length - 1; i += 1) tokens.push(run.slice(i, i + 2));
  }

  return tokens;
}

export function contentHash(text) {
  return crypto.createHash('sha256').update(normalizeWhitespace(text), 'utf8').digest('hex');
}

export function truncate(text, max = 160) {
  const value = normalizeWhitespace(text).replace(/\n+/g, ' ');
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}

export function hasCjk(text) {
  return CJK.test(text);
}

export function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
