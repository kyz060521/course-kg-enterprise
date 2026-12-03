import { withSession } from './neo4j.js';

const CONSTRAINTS = [
  `CREATE CONSTRAINT course_id IF NOT EXISTS FOR (n:Course) REQUIRE n.id IS UNIQUE`,
  `CREATE CONSTRAINT document_id IF NOT EXISTS FOR (n:Document) REQUIRE n.id IS UNIQUE`,
  `CREATE CONSTRAINT chunk_id IF NOT EXISTS FOR (n:Chunk) REQUIRE n.id IS UNIQUE`,
  `CREATE CONSTRAINT concept_key IF NOT EXISTS FOR (n:Concept) REQUIRE n.key IS UNIQUE`,
  `CREATE CONSTRAINT entity_id IF NOT EXISTS FOR (n:Concept) REQUIRE n.id IS UNIQUE`,
  `CREATE INDEX concept_name IF NOT EXISTS FOR (n:Concept) ON (n.name)`,
  `CREATE INDEX concept_status IF NOT EXISTS FOR (n:Concept) ON (n.status)`,
];

const FULLTEXT = [
  `CREATE FULLTEXT INDEX concept_search IF NOT EXISTS FOR (n:Concept) ON EACH [n.name, n.description, n.aliases]`,
];

export async function ensureNeo4jSchema() {
  await withSession(async (session) => {
    for (const statement of [...CONSTRAINTS, ...FULLTEXT]) {
      await session.run(statement);
    }
  });
}
