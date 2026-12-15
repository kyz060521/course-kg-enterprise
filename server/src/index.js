import fs from 'node:fs/promises';
import { config } from './config/index.js';
import { logger } from './core/logger.js';
import { buildContainer } from './container.js';
import { createApp } from './app.js';
import { ensureNeo4jSchema } from './db/neo4j-schema.js';
import { checkDbHealth } from './db/knex.js';
import { checkNeo4jHealth, closeNeo4j } from './db/neo4j.js';

async function waitForDependencies({ attempts = 20, delayMs = 2000 } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await checkDbHealth();
      await checkNeo4jHealth();
      await ensureNeo4jSchema();
      logger.info({ attempt }, 'dependencies ready');
      return;
    } catch (error) {
      logger.warn({ attempt, message: error.message }, 'dependencies not ready, retrying');
      if (attempt === attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

async function main() {
  await fs.mkdir(config.storage.dir, { recursive: true });
  await waitForDependencies();

  const container = buildContainer();
  await container.services.authService.bootstrapAdmin();
  await container.services.jobRunner.start();

  const app = createApp(container);
  const server = app.listen(config.port, '0.0.0.0', () => {
    logger.info(
      { port: config.port, env: config.nodeEnv, prefix: config.apiPrefix, llm: container.llmProvider.name, redis: container.redis?.status?.() ?? 'disabled' },
      'course-kg API started',
    );
  });
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');
    const forceTimer = setTimeout(() => {
      logger.error('graceful shutdown timed out, forcing exit');
      process.exit(1);
    }, 15_000);
    forceTimer.unref();

    await container.services.jobRunner.stop();
    await new Promise((resolve) => server.close(resolve));
    await container.redis?.close();
    await container.db.destroy();
    await closeNeo4j();
    logger.info('shutdown complete');
    process.exit(0);
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => logger.error({ err: reason }, 'unhandled rejection'));
  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'uncaught exception');
    shutdown('uncaughtException');
  });
}

main().catch((error) => {
  logger.fatal({ err: error }, 'failed to start');
  process.exit(1);
});
