import Knex from 'knex';
import { fileURLToPath } from 'node:url';
import { config } from '../config/index.js';

export function createDb(overrides = {}) {
  return Knex({
    client: 'pg',
    connection: overrides.connection ?? config.db.url,
    pool: overrides.pool ?? {
      min: config.db.poolMin,
      max: config.db.poolMax,
      acquireTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
    },
    migrations: {
      directory: fileURLToPath(new URL('../../migrations', import.meta.url)),
      tableName: 'knex_migrations',
      extension: 'js',
    },
    ...overrides.knex,
  });
}

export const db = createDb();

export async function checkDbHealth() {
  await db.raw('select 1');
  return true;
}
