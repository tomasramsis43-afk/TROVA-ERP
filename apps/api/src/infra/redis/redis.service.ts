import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

/** The small subset of ioredis the application uses; tests provide a fake that implements it. */
export interface RedisLike {
  status?: string;
  eval(script: string, numKeys: number, ...args: (string | number)[]): Promise<unknown>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: (string | number)[]): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  ping(): Promise<string>;
  quit(): Promise<unknown>;
  disconnect(): void;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
}

export type RedisState = 'disabled' | 'up' | 'down';

type StateListener = (state: RedisState) => void;

/**
 * One shared Redis connection for rate limits, cache, idempotency locks, circuit breakers and alert
 * de-duplication. When REDIS_URL is unset, or Redis is unreachable, every caller receives its own
 * in-memory fallback instead of an error: `run()` never throws because of Redis.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger('Redis');
  private readonly client: RedisLike | null;
  private readonly listeners = new Set<StateListener>();
  private lastState: RedisState;
  private lastErrorLogAt = 0;

  constructor(client?: RedisLike | null) {
    this.client = client !== undefined ? client : RedisService.connectFromEnv();
    this.lastState = this.client ? 'down' : 'disabled';
    if (this.client) {
      this.client.on('ready', () => this.setState('up'));
      this.client.on('end', () => this.setState('down'));
      this.client.on('close', () => this.setState('down'));
      // A Redis outage must never crash the process or print the connection URL (it may hold a password).
      this.client.on('error', (error) => this.logError(error));
      if (this.client.status === 'ready') this.lastState = 'up';
    }
  }

  private static connectFromEnv(): RedisLike | null {
    const url = process.env.REDIS_URL?.trim();
    if (!url) return null;
    return new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: Number(process.env.REDIS_CONNECT_TIMEOUT_MS) || 2_000,
      commandTimeout: Number(process.env.REDIS_COMMAND_TIMEOUT_MS) || 1_000,
      retryStrategy: (attempt) => Math.min(attempt * 250, 5_000),
    }) as unknown as RedisLike;
  }

  /** True when REDIS_URL is configured (regardless of whether Redis is currently reachable). */
  get configured(): boolean {
    return this.client !== null;
  }

  /** disabled = no REDIS_URL, up = connected, down = configured but unreachable right now. */
  get state(): RedisState {
    if (!this.client) return 'disabled';
    return this.client.status === 'ready' ? 'up' : 'down';
  }

  /** Subscribe to up/down transitions (used by alerting). Returns an unsubscribe function. */
  onStateChange(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Runs `operation` against Redis. When Redis is not configured, not ready, or the command fails or
   * times out, the `fallback` result is returned instead so the request is never failed by Redis.
   */
  async run<T>(operation: (client: RedisLike) => Promise<T>, fallback: () => T | Promise<T>): Promise<T> {
    const client = this.client;
    if (!client || client.status !== 'ready') return fallback();
    try {
      return await operation(client);
    } catch (error) {
      this.logError(error);
      this.setState('down');
      return fallback();
    }
  }

  /** Readiness probe: never throws. `latencyMs` is only set when Redis answered. */
  async ping(): Promise<{ state: RedisState; latencyMs?: number }> {
    if (!this.client) return { state: 'disabled' };
    const started = Date.now();
    try {
      await this.client.ping();
      this.setState('up');
      return { state: 'up', latencyMs: Date.now() - started };
    } catch (error) {
      this.logError(error);
      this.setState('down');
      return { state: 'down' };
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }

  private setState(next: RedisState): void {
    if (next === this.lastState) return;
    this.lastState = next;
    for (const listener of this.listeners) {
      try {
        listener(next);
      } catch {
        // A faulty listener must not affect Redis handling.
      }
    }
  }

  /** At most one log line per 30 seconds, and only the error message (never the URL or credentials). */
  private logError(error: unknown): void {
    const now = Date.now();
    if (now - this.lastErrorLogAt < 30_000) return;
    this.lastErrorLogAt = now;
    const message = error instanceof Error ? error.message : String(error);
    this.logger.warn(JSON.stringify({ event: 'redis_unavailable', message: message.replace(/redis:\/\/\S+/gi, 'redis://***') }));
  }
}
