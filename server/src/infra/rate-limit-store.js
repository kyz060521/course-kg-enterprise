/**
 * express-rate-limit 的 Redis store：多实例共享同一份计数，
 * 避免"每台机器各限 200 次"导致实际配额被放大。
 * Redis 出错时由调用方开启 passOnStoreError，退回放行/内存计数。
 */
export class RedisRateLimitStore {
  constructor({ client, prefix = 'kg:rl' } = {}) {
    this.client = client;
    this.prefix = prefix;
    this.windowMs = 60_000;
    // 声明 key 为全局共享（非进程内），express-rate-limit 不会额外加盐
    this.localKeys = false;
  }

  init(options = {}) {
    if (options.windowMs) this.windowMs = options.windowMs;
  }

  redisKey(key) {
    return `${this.prefix}:${key}`;
  }

  // 连接未就绪时快速失败，交给 passOnStoreError 决定放行策略
  assertReady() {
    if (!this.client.isReady) throw new Error('redis store not ready');
  }

  async increment(key) {
    this.assertReady();
    const redisKey = this.redisKey(key);
    const totalHits = await this.client.incr(redisKey);
    let ttl = await this.client.pTTL(redisKey);
    if (ttl < 0) {
      await this.client.pExpire(redisKey, this.windowMs);
      ttl = this.windowMs;
    }
    return { totalHits, resetTime: new Date(Date.now() + ttl) };
  }

  async decrement(key) {
    const redisKey = this.redisKey(key);
    const value = await this.client.decr(redisKey);
    if (value <= 0) await this.client.del(redisKey);
  }

  async resetKey(key) {
    await this.client.del(this.redisKey(key));
  }
}
