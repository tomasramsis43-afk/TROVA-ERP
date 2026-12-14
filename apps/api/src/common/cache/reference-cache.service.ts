import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { tenantStorage } from '../../database/tenant-context';
import { RedisService } from '../../infra/redis/redis.service';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

export interface CacheScope {
  /** Tenant + branch namespace. Keeps one tenant's cached reference data invisible to another. */
  key: string;
  /** Cross-tenant bypass requests are never cached: the same route would return different rows. */
  cacheable: boolean;
}

export interface CacheReadResult<T> {
  value: T;
  hit: boolean;
}

export interface ReferenceCacheOptions {
  /** Defaults to REFERENCE_CACHE_TTL_SECONDS (300). */
  ttlSeconds?: number;
  /** Values larger than this are returned but not cached. Defaults to 256 KiB. */
  maxValueBytes?: number;
}

const DEFAULT_TTL_SECONDS = 300;
const MAX_MEMORY_ENTRIES = 5_000;
const MAX_VALUE_BYTES = 256 * 1024;
const VERSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function digest(value: string): string {
  return createHash('sha1').update(value).digest('hex');
}

/**
 * Cache-aside for low-volatility reference data only (units, categories, product metadata,
 * settings, roles, permissions, areas/routes, currencies).
 *
 * Deliberately NOT used for stock balances, custody balances, treasury balances, credit limits
 * or journal state: those mutate inside financial transactions and must always be read fresh.
 *
 * Storage is Redis when REDIS_URL is reachable, with a bounded in-process fallback. Invalidation
 * bumps a per-namespace/per-tenant version, so another instance stops serving old values without
 * scanning Redis keys. Old entries expire through their TTL.
 */
@Injectable()
export class ReferenceCacheService {
  private readonly logger = new Logger('ReferenceCache');
  private readonly memory = new Map<string, MemoryEntry>();
  private readonly versions = new Map<string, number>();
  private hits = 0;
  private misses = 0;

  constructor(private readonly redis: RedisService) {}

  /** Tenant/branch partition for the current request. */
  scope(): CacheScope {
    const ctx = tenantStorage.getStore();
    if (!ctx) return { key: 'default', cacheable: true };
    if (ctx.bypass) return { key: 'bypass', cacheable: false };
    return { key: `${ctx.organizationId ?? 'default'}:${ctx.branchId ?? 'all'}`, cacheable: true };
  }

  /**
   * Returns the cached value or runs `loader` once and stores its JSON representation.
   * `key` should include every request parameter that changes the response (path, sorted query).
   */
  async getOrSet<T>(
    namespace: string,
    key: string,
    loader: () => Promise<T>,
    options: ReferenceCacheOptions = {},
  ): Promise<CacheReadResult<T>> {
    const scope = this.scope();
    if (!scope.cacheable) return { value: await loader(), hit: false };

    const ttlSeconds = options.ttlSeconds ?? positiveInt(process.env.REFERENCE_CACHE_TTL_SECONDS, DEFAULT_TTL_SECONDS);
    const maxValueBytes = options.maxValueBytes ?? positiveInt(process.env.REFERENCE_CACHE_MAX_VALUE_BYTES, MAX_VALUE_BYTES);
    const version = await this.version(namespace, scope.key);
    const cacheKey = `rc:v1:${namespace}:${scope.key}:${version}:${digest(key)}`;

    const raw = await this.redis.run(
      (client) => client.get(cacheKey),
      () => this.memoryGet(cacheKey),
    );
    if (raw !== null) {
      const parsed = this.parse<T>(raw);
      if (parsed.ok) {
        this.hits += 1;
        return { value: parsed.value, hit: true };
      }
      // Corrupt/legacy entry: drop it and reload.
      await this.redis.run(async (client) => client.del(cacheKey), () => this.memoryDelete(cacheKey));
    }

    this.misses += 1;
    const value = await loader();
    const json = this.serialize(value);
    if (json !== null && Buffer.byteLength(json, 'utf8') <= maxValueBytes) {
      const ttlMs = ttlSeconds * 1000;
      await this.redis.run(
        async (client) => {
          await client.set(cacheKey, json, 'PX', ttlMs);
          return true;
        },
        () => {
          this.memorySet(cacheKey, json, ttlMs);
          return true;
        },
      );
    }
    return { value, hit: false };
  }

  /** Invalidates every cached response in a namespace for the current tenant/branch. */
  async invalidate(namespace: string): Promise<void> {
    const scope = this.scope();
    if (!scope.cacheable) return;
    const versionKey = this.versionKey(namespace, scope.key);
    await this.redis.run(
      async (client) => {
        const next = await client.incr(versionKey);
        // The version key only needs to outlive any cached value from the previous version.
        await client.eval("redis.call('PEXPIRE', KEYS[1], ARGV[1]) return 1", 1, versionKey, VERSION_TTL_MS);
        return next;
      },
      () => {
        const next = (this.versions.get(versionKey) ?? 0) + 1;
        this.versions.set(versionKey, next);
        return next;
      },
    );
    this.deleteMemoryNamespace(namespace, scope.key);
  }

  /** Diagnostic snapshot exposed by /health/metrics. Never includes cached values. */
  snapshot() {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      hitRate: total === 0 ? 0 : Number((this.hits / total).toFixed(3)),
      memoryEntries: this.memory.size,
      redis: this.redis.state,
    };
  }

  private versionKey(namespace: string, scope: string): string {
    return `rc:v1:ver:${namespace}:${scope}`;
  }

  private async version(namespace: string, scope: string): Promise<string> {
    const key = this.versionKey(namespace, scope);
    return this.redis.run(
      async (client) => (await client.get(key)) ?? '0',
      () => String(this.versions.get(key) ?? 0),
    );
  }

  private serialize(value: unknown): string | null {
    try {
      const json = JSON.stringify(value);
      return typeof json === 'string' ? json : null;
    } catch {
      return null;
    }
  }

  private parse<T>(raw: string): { ok: true; value: T } | { ok: false } {
    try {
      return { ok: true, value: JSON.parse(raw) as T };
    } catch {
      return { ok: false };
    }
  }

  private memoryGet(key: string): string | null {
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.memory.delete(key);
      return null;
    }
    return entry.value;
  }

  private memorySet(key: string, value: string, ttlMs: number): void {
    if (this.memory.size >= MAX_MEMORY_ENTRIES && !this.memory.has(key)) this.evictMemory();
    this.memory.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  private memoryDelete(key: string): number {
    return this.memory.delete(key) ? 1 : 0;
  }

  private evictMemory(): void {
    const now = Date.now();
    for (const [key, entry] of this.memory) if (entry.expiresAt <= now) this.memory.delete(key);
    // Still full: drop oldest insertions first (Map preserves insertion order).
    for (const key of this.memory.keys()) {
      if (this.memory.size < MAX_MEMORY_ENTRIES) break;
      this.memory.delete(key);
    }
  }

  private deleteMemoryNamespace(namespace: string, scope: string): void {
    const prefix = `rc:v1:${namespace}:${scope}:`;
    for (const key of this.memory.keys()) if (key.startsWith(prefix)) this.memory.delete(key);
  }
}
