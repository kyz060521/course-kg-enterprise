import neo4j from 'neo4j-driver';
import { withSession } from '../../db/neo4j.js';
import { RELATION_TYPE_VALUES } from '../../domain/ontology.js';

const SEMANTIC_TYPES = RELATION_TYPE_VALUES;

function toNode(properties) {
  return {
    id: properties.id,
    key: properties.key,
    name: properties.name,
    type: properties.type,
    description: properties.description ?? '',
    status: properties.status ?? 'approved',
    confidence: Number(properties.confidence ?? 0),
    courseIds: properties.courseIds ?? [],
  };
}

function toEdge(record) {
  const rel = record.get('r');
  return {
    id: rel.properties.id,
    source: record.get('source'),
    target: record.get('target'),
    type: record.get('type'),
    status: rel.properties.status ?? 'approved',
    confidence: Number(rel.properties.confidence ?? 0),
  };
}

export function createGraphRepository() {
  return {
    async syncCourse(course) {
      await withSession((session) =>
        session.run(
          `MERGE (c:Course {id: $id})
           SET c.code = $code, c.title = $title, c.description = $description`,
          { id: course.id, code: course.code, title: course.title, description: course.description ?? '' },
        ),
      );
    },

    async syncChunks(course, chunks) {
      const rows = chunks.map((chunk) => ({
        id: chunk.id,
        document: chunk.documentFilename,
        page: chunk.pageNo,
        seq: chunk.seq,
        hash: chunk.contentHash,
        preview: chunk.text.slice(0, 160),
      }));
      await withSession(async (session) => {
        await session.run(
          `MERGE (c:Course {id: $courseId}) SET c.title = $title`,
          { courseId: course.id, title: course.title },
        );
        for (let i = 0; i < rows.length; i += 200) {
          const batch = rows.slice(i, i + 200);
          await session.run(
            `UNWIND $rows AS row
             MATCH (c:Course {id: $courseId})
             MERGE (d:Document {id: $courseId + ':' + row.document})
               SET d.name = row.document, d.courseId = $courseId
             MERGE (c)-[:HAS_DOCUMENT]->(d)
             MERGE (ch:Chunk {id: row.id})
               SET ch.courseId = $courseId, ch.document = row.document, ch.pageNo = row.page,
                   ch.seq = row.seq, ch.contentHash = row.hash, ch.preview = row.preview
             MERGE (d)-[:HAS_CHUNK]->(ch)
             MERGE (c)-[:HAS_CHUNK]->(ch)`,
            { courseId: course.id, rows: batch },
          );
        }
      });
    },

    async projectEntities(entities) {
      const rows = entities.map((entity) => ({
        id: entity.id,
        key: entity.key,
        name: entity.name,
        type: entity.type,
        description: entity.description ?? '',
        status: entity.status,
        confidence: Number(entity.confidence ?? 0),
        courseIds: entity.courseIds ?? [],
        source: entity.source ?? 'llm',
      }));
      await withSession(async (session) => {
        for (let i = 0; i < rows.length; i += 200) {
          await session.run(
            `UNWIND $rows AS row
             MERGE (n:Concept {key: row.key})
             SET n.id = row.id, n.name = row.name, n.type = row.type,
                 n.description = row.description, n.status = row.status,
                 n.confidence = row.confidence, n.courseIds = row.courseIds,
                 n.source = row.source`,
            { rows: rows.slice(i, i + 200) },
          );
        }
      });
    },

    async projectRelations(relations) {
      const groups = new Map();
      for (const relation of relations) {
        if (!SEMANTIC_TYPES.has(relation.type)) continue;
        const key = relation.type;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({
          id: relation.id,
          source: relation.sourceEntityId,
          target: relation.targetEntityId,
          status: relation.status,
          confidence: Number(relation.confidence ?? 0),
        });
      }
      await withSession(async (session) => {
        for (const [type, rows] of groups) {
          // type 已在 ONTOLOGY 白名单内，才允许拼入 Cypher 的关系类型
          await session.run(
            `UNWIND $rows AS row
             MATCH (a:Concept {id: row.source})
             MATCH (b:Concept {id: row.target})
             MERGE (a)-[r:${type} {id: row.id}]->(b)
             SET r.status = row.status, r.confidence = row.confidence`,
            { rows },
          );
        }
      });
    },

    async linkMentions(links) {
      const rows = links.map((link) => ({
        chunkId: link.chunkId,
        chunkEntityId: link.entityId,
        key: link.key,
        weight: Number(link.weight ?? 0.5),
        status: link.status ?? 'pending',
      }));
      await withSession(async (session) => {
        for (let i = 0; i < rows.length; i += 200) {
          await session.run(
            `UNWIND $rows AS row
             MATCH (ch:Chunk {id: row.chunkId})
             MATCH (n:Concept {key: row.key})
             MERGE (ch)-[m:MENTIONS {entityId: row.chunkEntityId}]->(n)
             SET m.weight = row.weight`,
            { rows: rows.slice(i, i + 200) },
          );
        }
      });
    },

    async updateEntityStatus(entity) {
      await withSession((session) =>
        session.run(
          `MATCH (n:Concept {key: $key}) SET n.status = $status, n.confidence = $confidence`,
          { key: entity.key, status: entity.status, confidence: Number(entity.confidence ?? 0) },
        ),
      );
    },

    async updateRelationStatus(relation) {
      if (!SEMANTIC_TYPES.has(relation.type)) return;
      await withSession((session) =>
        session.run(
          `MATCH (a:Concept {id: $source})-[r:${relation.type} {id: $id}]->(b:Concept {id: $target})
           SET r.status = $status`,
          { id: relation.id, source: relation.sourceEntityId, target: relation.targetEntityId, status: relation.status },
        ),
      );
    },

    async removeEntity(entity) {
      await withSession((session) => session.run(`MATCH (n:Concept {key: $key}) DETACH DELETE n`, { key: entity.key }));
    },

    async rebuild({ entities, relations, links }) {
      await withSession(async (session) => {
        await session.run(`MATCH (n:Concept) DETACH DELETE n`);
      });
      await this.projectEntities(entities);
      await this.projectRelations(relations);
      if (links.length > 0) await this.linkMentions(links);
    },

    async getGraph({ courseId, status, nodeTypes, relationTypes, limit = 300 }) {
      return withSession(async (session) => {
        const nodeResult = await session.run(
          `MATCH (n:Concept)
           WHERE ($courseId IS NULL OR $courseId IN n.courseIds)
             AND ($status IS NULL OR n.status = $status)
             AND ($nodeTypes IS NULL OR n.type IN $nodeTypes)
           RETURN n
           ORDER BY n.confidence DESC, n.name
           LIMIT $limit`,
          {
            courseId: courseId ?? null,
            status: status ?? null,
            nodeTypes: nodeTypes && nodeTypes.length > 0 ? nodeTypes : null,
            limit: neo4j.int(limit),
          },
        );

        const nodes = nodeResult.records.map((record) => toNode(record.get('n').properties));
        const ids = nodes.map((node) => node.id);
        if (ids.length === 0) return { nodes: [], edges: [] };

        const edgeResult = await session.run(
          `MATCH (a:Concept)-[r]->(b:Concept)
           WHERE a.id IN $ids AND b.id IN $ids
             AND ($relationTypes IS NULL OR type(r) IN $relationTypes)
             AND ($status IS NULL OR r.status = $status)
           RETURN r, a.id AS source, b.id AS target, type(r) AS type`,
          {
            ids,
            relationTypes: relationTypes && relationTypes.length > 0 ? relationTypes : null,
            status: status ?? null,
          },
        );

        return { nodes, edges: edgeResult.records.map(toEdge) };
      });
    },

    async neighbors(nodeId, depth = 1) {
      const safeDepth = Math.min(3, Math.max(1, Number(depth) || 1));
      return withSession(async (session) => {
        const nodeResult = await session.run(
          `MATCH (center:Concept {id: $nodeId})
           OPTIONAL MATCH (center)-[*1..${safeDepth}]-(n:Concept)
           RETURN collect(DISTINCT center) + collect(DISTINCT n) AS nodes`,
          { nodeId },
        );
        const nodes = (nodeResult.records[0]?.get('nodes') ?? []).map((node) => toNode(node.properties));
        const ids = nodes.map((node) => node.id).filter(Boolean);
        if (ids.length === 0) return { nodes: [], edges: [] };

        const edgeResult = await session.run(
          `MATCH (a:Concept)-[r]->(b:Concept)
           WHERE a.id IN $ids AND b.id IN $ids
           RETURN r, a.id AS source, b.id AS target, type(r) AS type
           LIMIT 500`,
          { ids },
        );
        return { nodes, edges: edgeResult.records.map(toEdge) };
      });
    },

    async searchConcepts(q, limit = 10) {
      return withSession(async (session) => {
        try {
          const result = await session.run(
            `CALL db.index.fulltext.queryNodes('concept_search', $q)
             YIELD node, score
             RETURN node, score LIMIT $limit`,
            { q, limit: neo4j.int(limit) },
          );
          return result.records.map((record) => ({
            ...toNode(record.get('node').properties),
            score: record.get('score'),
          }));
        } catch {
          const result = await session.run(
            `MATCH (n:Concept)
             WHERE n.name CONTAINS $q OR n.description CONTAINS $q
             RETURN n LIMIT $limit`,
            { q, limit: neo4j.int(limit) },
          );
          return result.records.map((record) => toNode(record.get('n').properties));
        }
      });
    },

    async subgraphForEntityIds(entityIds, limit = 60) {
      if (entityIds.length === 0) return { nodes: [], edges: [] };
      return withSession(async (session) => {
        const result = await session.run(
          `MATCH (a:Concept)-[r]->(b:Concept)
           WHERE (a.id IN $ids OR b.id IN $ids)
             AND a.status = 'approved' AND b.status = 'approved'
           RETURN a, b, r, type(r) AS type
           LIMIT $limit`,
          { ids: entityIds, limit: neo4j.int(limit) },
        );
        const nodeMap = new Map();
        const edges = [];
        for (const record of result.records) {
          const a = toNode(record.get('a').properties);
          const b = toNode(record.get('b').properties);
          nodeMap.set(a.id, a);
          nodeMap.set(b.id, b);
          const rel = record.get('r');
          edges.push({
            id: rel.properties.id,
            source: a.id,
            target: b.id,
            type: record.get('type'),
            status: rel.properties.status ?? 'approved',
            confidence: Number(rel.properties.confidence ?? 0),
          });
        }
        return { nodes: [...nodeMap.values()], edges: dedupeEdges(edges) };
      });
    },

    async stats() {
      return withSession(async (session) => {
        const result = await session.run(
          `MATCH (c:Concept) WITH count(c) AS concepts
           MATCH (co:Course) WITH concepts, count(co) AS courses
           MATCH (ch:Chunk) WITH concepts, courses, count(ch) AS chunks
           MATCH (:Concept)-[r]->(:Concept) RETURN concepts, courses, chunks, count(r) AS relations`,
        );
        const record = result.records[0];
        if (!record) return { concepts: 0, courses: 0, chunks: 0, relations: 0 };
        return {
          concepts: Number(record.get('concepts')),
          courses: Number(record.get('courses')),
          chunks: Number(record.get('chunks')),
          relations: Number(record.get('relations')),
        };
      });
    },
  };
}

function dedupeEdges(edges) {
  const unique = new Map();
  for (const edge of edges) {
    unique.set(`${edge.source}|${edge.type}|${edge.target}`, edge);
  }
  return [...unique.values()];
}
