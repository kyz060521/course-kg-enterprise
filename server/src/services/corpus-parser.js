import { errors } from '../core/errors.js';
import { normalizeWhitespace, contentHash, tokenize } from '../utils/text.js';

const MAX_DOCUMENTS = 100;
const MAX_PAGES = 5000;
const MAX_PAGE_CHARS = 500_000;

function asPages(pageList) {
  if (!Array.isArray(pageList)) return [];
  return pageList.map((page, index) => ({
    pageNo: Number(page.page_num ?? page.pageNo ?? page.page ?? index + 1) || index + 1,
    text: normalizeWhitespace(page.text ?? page.content ?? ''),
  }));
}

/**
 * 支持系统原有的 [{ filename, pages:[{text}] }] 结构，也支持 { documents:[...] } 包装。
 * 返回统一的 documents，不在此处落库，以便先做校验再创建任务。
 */
export function parseCorpusBuffer(buffer, originalName = 'upload.json') {
  const ext = originalName.toLowerCase().split('.').pop();
  if (ext !== 'json' && ext !== 'txt' && ext !== 'md') {
    throw errors.validation('仅支持 JSON / TXT / MD 语料');
  }

  let documents;
  if (ext === 'json') {
    let parsed;
    try {
      parsed = JSON.parse(buffer.toString('utf8'));
    } catch {
      throw errors.validation('JSON 语料解析失败，请检查文件格式');
    }
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.documents) ? parsed.documents : [parsed];
    documents = list.map((doc, index) => ({
      filename: String(doc.filename ?? doc.name ?? `document-${index + 1}.${ext}`).slice(0, 255),
      title: doc.title ? String(doc.title).slice(0, 200) : undefined,
      pages: asPages(doc.pages ?? doc.pageList ?? [{ text: doc.text ?? doc.content ?? '' }]),
    }));
  } else {
    const text = normalizeWhitespace(buffer.toString('utf8'));
    const pages = text.split('\f').map((part, index) => ({ pageNo: index + 1, text: part }));
    documents = [
      {
        filename: originalName.slice(0, 255),
        pages,
      },
    ];
  }

  if (documents.length === 0) throw errors.validation('语料中没有任何文档');
  if (documents.length > MAX_DOCUMENTS) throw errors.validation(`单次导入文档数不能超过 ${MAX_DOCUMENTS}`);

  let pageCount = 0;
  for (const doc of documents) {
    if (doc.pages.length > MAX_PAGES) throw errors.validation(`文档 ${doc.filename} 页数过多`);
    for (const page of doc.pages) {
      if (page.text.length > MAX_PAGE_CHARS) throw errors.validation(`文档 ${doc.filename} 单页文本过长`);
      pageCount += 1;
    }
  }
  if (pageCount === 0) throw errors.validation('语料中没有可导入的文本');

  return { documents, pageCount, contentHash: contentHash(documents.map((doc) => doc.pages.map((p) => p.text).join('\n')).join('\n')) };
}

export function buildChunks(documents) {
  const chunks = [];
  for (const doc of documents) {
    for (const page of doc.pages) {
      const text = normalizeWhitespace(page.text);
      if (text.length < 20) continue;
      const tokens = tokenize(text);
      chunks.push({
        documentFilename: doc.filename,
        pageNo: page.pageNo,
        text,
        contentHash: contentHash(text),
        tokenCount: tokens.length,
      });
    }
  }
  return chunks;
}

export function deriveCourseTitle(documents, fallback = '课程语料') {
  const first = documents[0]?.title || documents[0]?.filename?.replace(/\.[^.]+$/, '') || '';
  if (first && first.length <= 60) return first;
  return fallback;
}

export function slugifyCourseCode(title) {
  const base = String(title)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return base || `COURSE-${Date.now().toString(36).toUpperCase()}`;
}
