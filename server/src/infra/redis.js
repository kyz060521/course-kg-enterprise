import { createClient } from 'redis';
import { logger } from '../core/logger.js';

/**
 * Redis 是可选加速层：未配置 REDIS_URL 或连接失败时，服务照常启动，
 * 缓存退化为直查、限流退化为进程内计数。业务事实仍然只写 PostgreSQL。
 */

function redact(url) {
  return String(url).replace(/\/\/([^@/]+)@/, '//***@');
}

function createDisabled() {
  return {
    enabled: false,
    status: 'disabled',
    client: null,
    ping: async () => false,
    close: async () => {},
  };
}

export function createRedis({ url, logger: log = logger } = {}) {
  if (!url) return createDisabled();

  const client = createClient({
    url,
    // 未连接时不排队命令：宁可当场失败走降级，也不让 HTTP 请求卡住
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 3000,
      reconnectStrategy: (retries) => {
        if (retries > 10) {
          log.warn({ url: redact(url) }, 'redis 重连次数超限，缓存与共享限流降级');
          return new Error('redis reconnect limit reached');
        }
        return Math.min(retries * 200, 2000);
      },
    },
  });

  let healthy = false;
  client.on('ready', () => {
    healthy = true;
    log.info({ url: redact(url) }, 'redis ready');
  });
  client.on('end', () => {
    healthy = false;
  });
  client.on('error', (error) => {
    healthy = false;
    log.warn({ err: error, url: redact(url) }, 'redis error');
  });

  // 启动阶段不阻塞：后台连接，失败即降级
  const connecting = client.connect().catch((error) => {
    log.warn({ err: error, url: redact(url) }, 'redis 首次连接失败，按无缓存模式运行');
  });

  return {
    enabled: true,
    status: () => (healthy ? 'ok' : 'degraded'),
    client,
    connecting,
    async ping() {
      try {
        return (await client.ping()) === 'PONG';
      } catch {
        return false;
      }
    },
    async close() {
      try {
        if (client.isOpen) await client.quit();
        else client.destroy?.();
      } catch {
        try {
          client.destroy?.();
        } catch {
          // 连接已关闭，无需处理
        }
      }
    },
  };
}
