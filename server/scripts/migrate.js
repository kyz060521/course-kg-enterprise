import { db } from '../src/db/knex.js';
import { logger } from '../src/core/logger.js';

const direction = process.argv[2] ?? 'latest';

try {
  let result;
  if (direction === 'rollback') {
    result = await db.migrate.rollback();
  } else if (direction === 'status') {
    const list = await db.migrate.list();
    console.log(JSON.stringify(list, null, 2));
    process.exit(0);
  } else {
    result = await db.migrate.latest();
  }
  logger.info({ direction, result }, 'migration finished');
} catch (error) {
  logger.fatal({ err: error }, 'migration failed');
  process.exitCode = 1;
} finally {
  await db.destroy();
}
