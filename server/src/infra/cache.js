import crypto from 'node:crypto';

/**
 * 轻量缓存门面：读失败一律当作未命中，写失败只记日志。
 * 所有 key 带命名空间，便于多实例共享与按需清理。
 */
export function createCache({ redis, namespace = 'kg', defaultTtlSeconds = 60, logger } = {}) {
  const enabled = Boolean(redis?.enabled && redis.client);

  // 未就绪（首次连接中 / 断链重连）时按无缓存处理，保证请求不被拖住
  function usable() {
    return enabled && redis.client.isReady;
  }

  function key(parts) {
    return [namespace, ...parts].join(':');
  }

  function hash(text) {
    return crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 16);
  }

  async function getVersion(name) {
    if (!usable()) return '0';
    try {
      return (await redis.client.get(key(['ver', name]))) ?? '0';
    } catch (error) {
      logger?.warn?.({ err: error }, 'redis 读取版本号失败，按未命中处理');
      return '0';
    }
  }

  async function bumpVersion(name) {
    if (!usable()) return null;
    try {
      return await redis.client.incr(key(['ver', name]));
    } catch (error) {
      logger?.warn?.({ err: error }, 'redis 递增版本号失败');
      return null;
    }
  }

  async function getJson(keyParts) {
    if (!usable()) return null;
    try {
      const raw = await redis.client.get(key(keyParts));
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      logger?.warn?.({ err: error, key: key(keyParts) }, 'redis 读缓存失败，回源');
      return null;
    }
  }

  async function setJson(keyParts, value, ttlSeconds = defaultTtlSeconds) {
    if (!usable()) return false;
    try {
      await redis.client.set(key(keyParts), JSON.stringify(value), { EX: Math.max(1, Math.floor(ttlSeconds)) });
      return true;
    } catch (error) {
      logger?.warn?.({ err: error, key: key(keyParts) }, 'redis 写缓存失败');
      return false;
    }
  }

  return { enabled, key, hash, getVersion, bumpVersion, getJson, setJson };
}

