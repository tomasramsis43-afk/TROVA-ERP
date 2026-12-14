import { RedisService } from '../../infra/redis/redis.service';

export interface HitResult {
  count: number;
  /** Milliseconds until the window resets. */
  ttlMs: number;
}

export interface SlotResult {
  acquired: boolean;
  /** Counter value after the attempt (current in-flight requests). */
  inFlight: number;
}

/** Atomic fixed-window counter: INCR, set the expiry on the first hit, and repair a missing expiry. */
const HIT_SCRIPT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]) end
return {c, ttl}
`;

/** Takes a concurrency slot, or gives it straight back when the cap is reached. */
const ACQUIRE_SCRIPT = `
local c = redis.call('INCR', KEYS[1])
redis.call('PEXPIRE', KEYS[1], ARGV[1])
if c > tonumber(ARGV[2]) then
  redis.call('DECR', KEYS[1])
  return {0, c - 1}
end
return {1, c}
`;

const RELEASE_SCRIPT = `
local c = redis.call('DECR', KEYS[1])
if c <= 0 then redis.call('DEL', KEYS[1]) end
return c
`;

interface MemoryEntry {
  count: number;
  resetAt: number;
}

/** Bounded in-memory store: used when Redis is not configured or is temporarily unreachable. */
export class MemoryRateLimitStore {
  private readonly windows = new Map<string, MemoryEntry>();
  private readonly slots = new Map<string, MemoryEntry>();

  constructor(private readonly maxEntries = 50_000, private readonly now: () => number = Date.now) {}

  hit(key: string, windowMs: number): HitResult {
    const now = this.now();
    let entry = this.windows.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      this.windows.set(key, entry);
      this.evictIfNeeded(this.windows);
    }
    entry.count += 1;
    return { count: entry.count, ttlMs: Math.max(0, entry.resetAt - now) };
  }

  acquire(key: string, max: number, leaseMs: number): SlotResult {
    const now = this.now();
    let entry = this.slots.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + leaseMs };
      this.slots.set(key, entry);
      this.evictIfNeeded(this.slots);
    }
    if (entry.count >= max) return { acquired: false, inFlight: entry.count };
    entry.count += 1;
    entry.resetAt = now + leaseMs;
    return { acquired: true, inFlight: entry.count };
  }

  release(key: string): void {
    const entry = this.slots.get(key);
    if (!entry) return;
    entry.count -= 1;
    if (entry.count <= 0) this.slots.delete(key);
  }

  get size(): number {
    return this.windows.size + this.slots.size;
  }

  private evictIfNeeded(map: Map<string, MemoryEntry>): void {
    if (map.size <= this.maxEntries) return;
    const now = this.now();
    for (const [key, entry] of map) if (entry.resetAt <= now) map.delete(key);
    // Still over the cap: drop the oldest insertions (Map preserves insertion order).
    for (const key of map.keys()) {
      if (map.size <= this.maxEntries) break;
      map.delete(key);
    }
  }
}

export interface Slot {
  acquired: boolean;
  inFlight: number;
  /** Idempotent: safe to call more than once. */
  release: () => Promise<void>;
}

/**
 * Rate-limit storage that prefers Redis (shared across instances) and falls back to local memory for the
 * single call that cannot reach Redis, so an outage degrades to per-instance limits instead of failing requests.
 */
export class RateLimitStore {
  private readonly memory: MemoryRateLimitStore;

  constructor(private readonly redis: RedisService, memory?: MemoryRateLimitStore) {
    this.memory = memory ?? new MemoryRateLimitStore();
  }

  async hit(key: string, windowMs: number): Promise<HitResult> {
    return this.redis.run<HitResult>(
      async (client) => {
        const [count, ttl] = (await client.eval(HIT_SCRIPT, 1, `rl:${key}`, windowMs)) as [number, number];
        return { count: Number(count), ttlMs: Number(ttl) };
      },
      () => this.memory.hit(key, windowMs),
    );
  }

  async acquire(key: string, max: number, leaseMs: number): Promise<Slot> {
    let usedRedis = false;
    const result = await this.redis.run<SlotResult>(
      async (client) => {
        const [ok, inFlight] = (await client.eval(ACQUIRE_SCRIPT, 1, `cc:${key}`, leaseMs, max)) as [number, number];
        usedRedis = true;
        return { acquired: Number(ok) === 1, inFlight: Number(inFlight) };
      },
      () => this.memory.acquire(key, max, leaseMs),
    );
    let released = false;
    return {
      ...result,
      release: async () => {
        if (!result.acquired || released) return;
        released = true;
        // Release where the slot was taken, so a mid-request Redis outage cannot corrupt either counter.
        if (usedRedis) await this.redis.run(async (client) => client.eval(RELEASE_SCRIPT, 1, `cc:${key}`), () => undefined);
        else this.memory.release(key);
      },
    };
  }
}
