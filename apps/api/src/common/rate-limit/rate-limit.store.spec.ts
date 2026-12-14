import { FakeRedis } from '../../infra/redis/fake-redis';
import { RedisService } from '../../infra/redis/redis.service';
import { MemoryRateLimitStore, RateLimitStore } from './rate-limit.store';

describe('MemoryRateLimitStore', () => {
  it('counts hits inside a window and resets afterwards', () => {
    let now = 1_000;
    const store = new MemoryRateLimitStore(100, () => now);
    expect(store.hit('k', 1000).count).toBe(1);
    expect(store.hit('k', 1000).count).toBe(2);
    now += 1_001;
    expect(store.hit('k', 1000).count).toBe(1);
  });

  it('caps concurrency and frees slots on release', () => {
    const store = new MemoryRateLimitStore();
    expect(store.acquire('c', 2, 10_000).acquired).toBe(true);
    expect(store.acquire('c', 2, 10_000).acquired).toBe(true);
    expect(store.acquire('c', 2, 10_000).acquired).toBe(false);
    store.release('c');
    expect(store.acquire('c', 2, 10_000).acquired).toBe(true);
  });

  it('stays bounded under a flood of distinct keys', () => {
    const store = new MemoryRateLimitStore(50);
    for (let i = 0; i < 500; i++) store.hit(`ip-${i}`, 60_000);
    expect(store.size).toBeLessThanOrEqual(50);
  });
});

describe('RateLimitStore', () => {
  it('uses Redis counters when available', async () => {
    const fake = new FakeRedis();
    const store = new RateLimitStore(new RedisService(fake));
    expect((await store.hit('a', 60_000)).count).toBe(1);
    expect((await store.hit('a', 60_000)).count).toBe(2);
    expect(fake.store.has('rl:a')).toBe(true);
  });

  it('falls back to memory without Redis configured', async () => {
    const store = new RateLimitStore(new RedisService(null));
    expect((await store.hit('a', 60_000)).count).toBe(1);
    expect((await store.hit('a', 60_000)).count).toBe(2);
  });

  it('keeps enforcing limits per instance when Redis fails mid-flight', async () => {
    const fake = new FakeRedis();
    const store = new RateLimitStore(new RedisService(fake));
    fake.failing = true;
    expect((await store.hit('a', 60_000)).count).toBe(1);
    expect((await store.hit('a', 60_000)).count).toBe(2);
  });

  it('enforces and releases concurrency slots through Redis, exactly once per slot', async () => {
    const fake = new FakeRedis();
    const store = new RateLimitStore(new RedisService(fake));
    const one = await store.acquire('u', 1, 10_000);
    expect(one.acquired).toBe(true);
    expect((await store.acquire('u', 1, 10_000)).acquired).toBe(false);
    await one.release();
    await one.release(); // idempotent
    expect((await store.acquire('u', 1, 10_000)).acquired).toBe(true);
  });

  it('releases a memory slot in memory even if Redis comes back before the response ends', async () => {
    const fake = new FakeRedis();
    const redis = new RedisService(fake);
    const store = new RateLimitStore(redis);
    fake.failing = true;
    const slot = await store.acquire('u', 1, 10_000);
    expect(slot.acquired).toBe(true);
    fake.failing = false;
    await slot.release();
    fake.failing = true;
    expect((await store.acquire('u', 1, 10_000)).acquired).toBe(true);
  });
});
