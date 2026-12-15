import { describe, expect, it } from 'vitest';
import { RedisRateLimitStore } from '../../src/infra/rate-limit-store.js';

function fakeClient() {
  const counters = new Map();
  const ttls = new Map();
  return {
    counters,
    ttls,
    isReady: true,
    async incr(key) {
      const next = (counters.get(key) ?? 0) + 1;
      counters.set(key, next);
      return next;
    },
    async decr(key) {
      const next = (counters.get(key) ?? 0) - 1;
      counters.set(key, next);
      return next;
    },
    async pTTL(key) {
      return ttls.has(key) ? ttls.get(key) : -1;
    },
    async pExpire(key, ms) {
      ttls.set(key, ms);
      return 1;
    },
    async del(key) {
      counters.delete(key);
      ttls.delete(key);
      return 1;
    },
  };
}

describe('Redis 限流 store', () => {
  it('首次自增同时设置过期时间', async () => {
    const client = fakeClient();
    const store = new RedisRateLimitStore({ client, prefix: 'kg:rl' });
    store.init({ windowMs: 60_000 });

    const first = await store.increment('1.2.3.4');
    expect(first.totalHits).toBe(1);
    expect(first.resetTime.getTime()).toBeGreaterThan(Date.now());
    expect(client.ttls.get('kg:rl:1.2.3.4')).toBe(60_000);
  });

  it('同一 key 累加，窗口内不重置', async () => {
    const client = fakeClient();
    const store = new RedisRateLimitStore({ client, prefix: 'kg:rl' });
    store.init({ windowMs: 60_000 });

    await store.increment('1.2.3.4');
    const second = await store.increment('1.2.3.4');
    expect(second.totalHits).toBe(2);
    expect(client.ttls.get('kg:rl:1.2.3.4')).toBe(60_000);
  });

  it('decrement 到 0 时清理 key，resetKey 直接删除', async () => {
    const client = fakeClient();
    const store = new RedisRateLimitStore({ client });

    await store.increment('k');
    await store.decrement('k');
    expect(client.counters.has('kg:rl:k')).toBe(false);

    await store.increment('k');
    await store.resetKey('k');
    expect(client.counters.has('kg:rl:k')).toBe(false);
  });

  it('声明为全局 key，避免多副本各自加盐', () => {
    const store = new RedisRateLimitStore({ client: fakeClient() });
    expect(store.localKeys).toBe(false);
  });
});

