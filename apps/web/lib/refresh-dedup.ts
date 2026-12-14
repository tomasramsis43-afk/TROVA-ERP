/**
 * Coalesces token refreshes for the same refresh token so parallel 401 responses
 * from the web proxy do not trigger single-use refresh-token reuse detection on the API.
 *
 * Concurrent callers share the in-flight call. With `ttlMs` > 0 a successful result is also
 * reused for that long: requests that started with the old cookie but receive their 401 after
 * the refresh finished would otherwise present the already-rotated token and look like theft.
 * Failed refreshes (null) are never cached.
 */
export function createRefreshDeduplicator<T>(options: { ttlMs?: number } = {}) {
  const ttlMs = options.ttlMs ?? 0;
  const inflight = new Map<string, Promise<T | null>>();
  const recent = new Map<string, { value: T; expiresAt: number }>();

  function prune(now: number) {
    for (const [key, entry] of recent) {
      if (entry.expiresAt <= now) recent.delete(key);
    }
  }

  return function deduplicate(key: string, work: () => Promise<T | null>): Promise<T | null> {
    const now = Date.now();
    const cached = recent.get(key);
    if (cached) {
      if (cached.expiresAt > now) return Promise.resolve(cached.value);
      recent.delete(key);
    }
    const existing = inflight.get(key);
    if (existing) return existing;
    const promise = work()
      .then((value) => {
        if (value !== null && ttlMs > 0) {
          prune(Date.now());
          recent.set(key, { value, expiresAt: Date.now() + ttlMs });
        }
        return value;
      })
      .finally(() => {
        inflight.delete(key);
      });
    inflight.set(key, promise);
    return promise;
  };
}
