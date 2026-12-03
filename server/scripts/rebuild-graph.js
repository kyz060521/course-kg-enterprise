import { db } from '../src/db/knex.js';
import { logger } from '../src/core/logger.js';
import { buildContainer } from '../src/container.js';
import { ensureNeo4jSchema } from '../src/db/neo4j-schema.js';
import { closeNeo4j } from '../src/db/neo4j.js';

/**
 * 图谱灾备重建：先按 PostgreSQL 的课程/分块重建结构与出处，
 * 再由实体、关系、提及链接重建概念层。可重复执行。
 */
async function main() {
  await ensureNeo4jSchema();
  const container = buildContainer();
  const { graph, courses, chunks, entities, relations, chunkLinks } = container.repositories;

  const { items: courseList } = await courses.list({ page: 1, pageSize: 100 });
  for (const course of courseList) {
    const full = await courses.getById(course.id);
    await graph.syncCourse(full);
    const courseChunks = await chunks.listByCourseAll(course.id);
    await graph.syncChunks(full, courseChunks);
    logger.info({ course: course.title, chunks: courseChunks.length }, 'course projection synced');
  }

  const [allEntities, allRelations, allLinks] = await Promise.all([
    entities.listForProjection(),
    relations.listForProjection(),
    chunkLinks.listAll(),
  ]);
  await graph.rebuild({ entities: allEntities, relations: allRelations, links: allLinks });
  const stats = await graph.stats();
  console.log(JSON.stringify(stats, null, 2));
  await db.destroy();
  await closeNeo4j();
}

main().catch(async (error) => {
  logger.fatal({ err: error }, 'graph rebuild failed');
  await db.destroy().catch(() => {});
  await closeNeo4j().catch(() => {});
  process.exit(1);
});
