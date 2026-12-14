import { FakeRedis } from './fake-redis';
import { RedisService } from './redis.service';

describe('RedisService', () => {
  it('is disabled and uses the fallback when REDIS_URL is not configured', async () => {
    const redis = new RedisService(null);
    expect(redis.configured).toBe(false);
    expect(redis.state).toBe('disabled');
    const value = await redis.run(async () => 'redis', () => 'memory');
    expect(value).toBe('memory');
    expect(await redis.ping()).toEqual({ state: 'disabled' });
  });

  it('runs against Redis when it is ready', async () => {
    const fake = new FakeRedis();
    const redis = new RedisService(fake);
    expect(redis.state).toBe('up');
    expect(await redis.run(async (c) => c.ping(), () => 'fallback')).toBe('PONG');
  });

  it('falls back (and reports down) when a command fails, then recovers', async () => {
    const fake = new FakeRedis();
    const redis = new RedisService(fake);
    const states: string[] = [];
    redis.onStateChange((s) => states.push(s));

    fake.failing = true;
    expect(await redis.run(async (c) => c.ping(), () => 'fallback')).toBe('fallback');
    expect(states).toContain('down');

    fake.failing = false;
    expect((await redis.ping()).state).toBe('up');
    expect(states).toEqual(['down', 'up']);
  });

  it('does not touch Redis while the connection is not ready', async () => {
    const fake = new FakeRedis();
    fake.status = 'reconnecting';
    const redis = new RedisService(fake);
    const spy = jest.spyOn(fake, 'ping');
    expect(await redis.run(async (c) => c.ping(), () => 'fallback')).toBe('fallback');
    expect(spy).not.toHaveBeenCalled();
    expect(redis.state).toBe('down');
  });

  it('never leaks the connection URL in logs', async () => {
    const fake = new FakeRedis();
    const redis = new RedisService(fake);
    const warn = jest.spyOn((redis as unknown as { logger: { warn: (m: string) => void } }).logger, 'warn').mockImplementation();
    fake.emit('error', new Error('connect failed redis://user:supersecret@host:6379'));
    const line = String(warn.mock.calls[0]?.[0]);
    expect(line).not.toContain('supersecret');
    expect(line).toContain('redis://***');
  });
});
