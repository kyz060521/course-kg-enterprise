import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config/index.js';
import { errors } from '../core/errors.js';

async function ensureDir() {
  await fs.mkdir(config.storage.dir, { recursive: true });
}

export async function persistStagedCorpus(jobId, documents) {
  await ensureDir();
  const filename = `${jobId}.json`;
  const fullPath = path.join(config.storage.dir, filename);
  await fs.writeFile(fullPath, JSON.stringify({ documents }, null, 0), 'utf8');
  return filename;
}

export async function readStagedCorpus(filename) {
  if (!/^[a-f0-9-]{36}\.json$/.test(filename)) throw errors.validation('暂存文件标识非法');
  const fullPath = path.join(config.storage.dir, filename);
  try {
    const raw = await fs.readFile(fullPath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === 'ENOENT') throw errors.notFound('导入暂存文件已失效，请重新上传');
    throw error;
  }
}

export async function removeStagedCorpus(filename) {
  if (!filename || !/^[a-f0-9-]{36}\.json$/.test(filename)) return;
  await fs.rm(path.join(config.storage.dir, filename), { force: true });
}
