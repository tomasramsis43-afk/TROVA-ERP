import { RedisService } from '../../infra/redis/redis.service';
import { ReferenceCacheService } from './reference-cache.service';

describe('ReferenceCacheService', () => {
  it('returns loader result on miss and cached value on hit (memory fallback)', async () => {
    const redis = new RedisService(null);
    const cache = new ReferenceCacheService(redis);
    let calls = 0;
    const loader = async () => {
      calls += 1;
      return { value: 42 };
    };
    const first = await cache.getOrSet('ns', 'key', loader);
    const second = await cache.getOrSet('ns', 'key', loader);
    expect(first.hit).toBe(false);
    expect(first.value).toEqual({ value: 42 });
    expect(second.hit).toBe(true);
    expect(second.value).toEqual({ value: 42 });
    expect(calls).toBe(1);
  });

  it('invalidation bumps the version so stale entries are not served', async () => {
    const redis = new RedisService(null);
    const cache = new ReferenceCacheService(redis);
    let calls = 0;
    const loader = async () => ({ n: ++calls });
    await cache.getOrSet('ns', 'key', loader);
    await cache.invalidate('ns');
    const after = await cache.getOrSet('ns', 'key', loader);
    expect(after.hit).toBe(false);
    expect(after.value).toEqual({ n: 2 });
  });

  it('does not cache when the tenant context is in bypass mode', async () => {
    const redis = new RedisService(null);
    const cache = new ReferenceCacheService(redis);
    const { tenantStorage } = await import('../../database/tenant-context');
    let calls = 0;
    const loader = async () => ({ n: ++calls });
    await tenantStorage.run({ organizationId: 'org', bypass: true, branchId: null }, async () => {
      await cache.getOrSet('ns', 'key', loader);
      await cache.getOrSet('ns', 'key', loader);
    });
    expect(calls).toBe(2);
  });
});
