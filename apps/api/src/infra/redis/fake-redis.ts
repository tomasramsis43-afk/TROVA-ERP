import type { RedisLike } from './redis.service';

/** Minimal in-process Redis stand-in for unit tests (strings, counters, expiry and the Lua scripts we use). */
export class FakeRedis implements RedisLike {
  status = 'ready';
  failing = false;
  readonly store = new Map<string, { value: string; expiresAt?: number }>();
  private readonly handlers = new Map<string, ((...args: unknown[]) => void)[]>();

  constructor(private readonly now: () => number = Date.now) {}

  on(event: string, listener: (...args: unknown[]) => void): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), listener]);
    return this;
  }

  emit(event: string, ...args: unknown[]): void {
    for (const handler of this.handlers.get(event) ?? []) handler(...args);
  }

  private guard(): void {
    if (this.failing) throw new Error('fake redis failure');
  }

  private live(key: string) {
    const entry = this.store.get(key);
    if (entry?.expiresAt !== undefined && entry.expiresAt <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry;
  }

  async get(key: string): Promise<string | null> {
    this.guard();
    return this.live(key)?.value ?? null;
  }

  async set(key: string, value: string, ...args: (string | number)[]): Promise<unknown> {
    this.guard();
    const upper = args.map((a) => (typeof a === 'string' ? a.toUpperCase() : a));
    const nx = upper.includes('NX');
    if (nx && this.live(key)) return null;
    const px = upper.indexOf('PX');
    const ex = upper.indexOf('EX');
    const expiresAt = px >= 0 ? this.now() + Number(args[px + 1]) : ex >= 0 ? this.now() + Number(args[ex + 1]) * 1000 : undefined;
    this.store.set(key, { value, expiresAt });
    return 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    this.guard();
    let removed = 0;
    for (const key of keys) if (this.store.delete(key)) removed += 1;
    return removed;
  }

  async incr(key: string): Promise<number> {
    this.guard();
    const next = Number(this.live(key)?.value ?? 0) + 1;
    this.store.set(key, { value: String(next), expiresAt: this.live(key)?.expiresAt });
    return next;
  }

  async ping(): Promise<string> {
    this.guard();
    return 'PONG';
  }

  /** Recognises the scripts by their shape; enough to exercise atomic-counter logic in unit tests. */
  async eval(script: string, _numKeys: number, ...args: (string | number)[]): Promise<unknown> {
    this.guard();
    const key = String(args[0]);
    if (script.includes("PTTL")) {
      const windowMs = Number(args[1]);
      const count = await this.incr(key);
      const entry = this.store.get(key)!;
      if (count === 1 || entry.expiresAt === undefined) entry.expiresAt = this.now() + windowMs;
      return [count, Math.max(0, entry.expiresAt - this.now())];
    }
    if (script.includes("c - 1")) {
      const leaseMs = Number(args[1]);
      const max = Number(args[2]);
      const count = await this.incr(key);
      this.store.get(key)!.expiresAt = this.now() + leaseMs;
      if (count > max) {
        this.store.set(key, { value: String(count - 1), expiresAt: this.store.get(key)!.expiresAt });
        return [0, count - 1];
      }
      return [1, count];
    }
    if (script.includes("DECR")) {
      const next = Number(this.live(key)?.value ?? 0) - 1;
      if (next <= 0) this.store.delete(key);
      else this.store.set(key, { value: String(next), expiresAt: this.live(key)?.expiresAt });
      return next;
    }
    throw new Error('FakeRedis: unsupported script');
  }

  async quit(): Promise<unknown> {
    return 'OK';
  }

  disconnect(): void {}
}
