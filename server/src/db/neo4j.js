import neo4j from 'neo4j-driver';
import { config } from '../config/index.js';

export const neo4jDriver = neo4j.driver(
  config.neo4j.uri,
  neo4j.auth.basic(config.neo4j.user, config.neo4j.password),
  {
    maxConnectionPoolSize: 20,
    connectionAcquisitionTimeout: 10_000,
    connectionTimeout: 8_000,
    maxTransactionRetryTime: 15_000,
  },
);

export async function withSession(fn) {
  const session = neo4jDriver.session({ defaultAccessMode: neo4j.session.WRITE });
  try {
    return await fn(session);
  } finally {
    await session.close();
  }
}

export async function withReadSession(fn) {
  const session = neo4jDriver.session({ defaultAccessMode: neo4j.session.READ });
  try {
    return await fn(session);
  } finally {
    await session.close();
  }
}

export async function checkNeo4jHealth() {
  await neo4jDriver.verifyConnectivity();
  return true;
}

export async function closeNeo4j() {
  await neo4jDriver.close();
}
