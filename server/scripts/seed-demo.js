import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../src/config/index.js';
import { db } from '../src/db/knex.js';
import { logger } from '../src/core/logger.js';
import { buildContainer } from '../src/container.js';
import { ensureNeo4jSchema } from '../src/db/neo4j-schema.js';
import { closeNeo4j } from '../src/db/neo4j.js';
import { hashPassword } from '../src/utils/password.js';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const privateCorpusPath = path.resolve(serverRoot, '../corpus/all_courses_data.json');
const sampleCorpusPath = path.resolve(serverRoot, '../corpus/sample_courses_data.json');
const corpusPath = process.argv[2] ?? (existsSync(privateCorpusPath) ? privateCorpusPath : sampleCorpusPath);

const DEMO_USERS = [
  { email: 'admin@course-kg.local', name: '系统管理员', role: 'admin', password: config.bootstrapAdmin.password },
  { email: 'editor@course-kg.local', name: '课程编辑', role: 'editor', password: 'Editor@123456' },
  { email: 'viewer@course-kg.local', name: '课程访客', role: 'viewer', password: 'Viewer@123456' },
];

async function ensureUsers(container) {
  const created = [];
  for (const demo of DEMO_USERS) {
    const existing = await container.repositories.users.findByEmail(demo.email);
    if (existing) continue;
    const user = await container.repositories.users.create({
      email: demo.email,
      passwordHash: await hashPassword(demo.password),
      name: demo.name,
      role: demo.role,
    });
    created.push(user.email);
  }
  return created;
}

async function runJobToCompletion(container, job) {
  const runner = container.services.jobRunner;
  await runner.processJob(job);
}

async function main() {
  await fs.mkdir(config.storage.dir, { recursive: true });
  await db.migrate.latest();
  await ensureNeo4jSchema();

  const container = buildContainer();
  await container.services.authService.bootstrapAdmin();
  const createdUsers = await ensureUsers(container);

  const buffer = await fs.readFile(corpusPath);
  const existingCourse = await container.repositories.courses.findByCode('AI-BASICS');
  const existingChunks = existingCourse ? await existingCourseChunks(container, existingCourse.id) : 0;

  let importStatus = null;
  if (!existingCourse || existingChunks === 0) {
    const job = await container.services.corpusImportService.createJob({
      buffer,
      originalName: path.basename(corpusPath),
      courseTitle: '人工智能基础',
      courseCode: 'AI-BASICS',
      courseDescription: '人工智能基础演示课程，使用合成语料，覆盖概念、搜索、知识表示与机器学习基础。',
      actor: await container.repositories.users.findByEmail(DEMO_USERS[0].email),
      requestId: 'seed',
      ip: '127.0.0.1',
      userAgent: 'seed-script',
    });
    await runJobToCompletion(container, job);
    importStatus = (await container.repositories.importJobs.getById(job.id))?.status;
  } else {
    logger.info({ courseId: existingCourse.id, chunks: existingChunks }, 'corpus already seeded, skipping import');
  }

  const course = await container.repositories.courses.findByCode('AI-BASICS');
  const pendingChunks = await container.repositories.chunks.countPendingExtraction(course.id);
  let extractionStatus = null;
  if (pendingChunks > 0) {
    const job = await container.services.extractionService.createJob({
      courseId: course.id,
      actor: await container.repositories.users.findByEmail(DEMO_USERS[0].email),
      requestId: 'seed',
      ip: '127.0.0.1',
      userAgent: 'seed-script',
    });
    await runJobToCompletion(container, job);
    extractionStatus = (await container.repositories.importJobs.getById(job.id))?.status;
  } else {
    logger.info('all chunks already extracted, skipping extraction');
  }

  // 演示数据治理：高置信实体/关系通过审核，保留少量低置信实体给审核台演示
  const { items: allEntities } = await container.repositories.entities.list({ page: 1, pageSize: 500, status: 'pending' });
  const approvedIds = allEntities.filter((entity) => entity.confidence >= 0.58).map((entity) => entity.id);
  if (approvedIds.length > 0) {
    const approved = await container.repositories.entities.bulkUpdateStatus(approvedIds, 'approved');
    await container.repositories.graph.projectEntities(approved);
  }
  const { items: pendingRelations } = await container.repositories.relations.list({ page: 1, pageSize: 1000, status: 'pending' });
  if (pendingRelations.length > 0) {
    const approved = await container.repositories.relations.bulkUpdateStatus(
      pendingRelations.map((relation) => relation.id),
      'approved',
    );
    await container.repositories.graph.projectRelations(approved);
  }

  container.services.retrievalService.invalidate();
  const stats = await container.repositories.graph.stats();

  console.log('\n================ 演示数据初始化完成 ================');
  console.log(`课程：${course.title}（${course.code}）`);
  console.log(`导入任务：${importStatus ?? 'skipped'}；抽取任务：${extractionStatus ?? 'skipped'}`);
  console.log(`分块：${await container.repositories.chunks.count()}`);
  console.log(`实体：${JSON.stringify(await container.repositories.entities.countByStatus())}`);
  console.log(`关系：${JSON.stringify(await container.repositories.relations.countByStatus())}`);
  console.log(`Neo4j 投影：${JSON.stringify(stats)}`);
  if (createdUsers.length > 0) console.log(`新建账号：${createdUsers.join(', ')}`);
  console.log('登录账号：');
  for (const demo of DEMO_USERS) console.log(`  ${demo.role.padEnd(6)} ${demo.email}  /  ${demo.password}`);
  console.log('===================================================\n');

  await container.services.jobRunner.stop();
  await db.destroy();
  await closeNeo4j();
}

async function existingCourseChunks(container, courseId) {
  return container.repositories.chunks.countByCourse(courseId);
}

main().catch(async (error) => {
  logger.fatal({ err: error }, 'seed failed');
  await db.destroy().catch(() => {});
  await closeNeo4j().catch(() => {});
  process.exit(1);
});
