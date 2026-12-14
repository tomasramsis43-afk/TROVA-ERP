# performance-audit

**Domain:** Load testing, database performance, concurrency, caching and resource optimization.

## When to use

Use this skill when verifying the system supports the target load (20+ concurrent employees), optimizing slow queries, tuning indexes, or analyzing cache/memory/CPU usage.

## Target (from mission)

More than 20 concurrent employees. Progressive load test:
- 5 concurrent users
- 10 concurrent users
- 20 concurrent users
- 30 concurrent users

Test scenarios: login, dashboard, API reads, API writes, inventory transactions, financial transactions, database contention.

Metrics to measure: average latency, P95, P99, error rate, memory usage, CPU usage, database connections.

**Do not claim 30-user support unless a real test demonstrates it.**

## Actual performance features (from code)

- **Rate limiting with concurrency caps:** `RateLimitStore.acquire()` limits in-flight requests per user (`concurrency.max`, `leaseMs`).
- **Reference cache:** `ReferenceCacheService` with TTL and max value bytes (`REFERENCE_CACHE_TTL_SECONDS`, `REFERENCE_CACHE_MAX_VALUE_BYTES`).
- **Compression:** `compressionMiddleware()` gzip/brotli for JSON/text.
- **Prisma transaction timeouts:** `maxWait: 10_000`, `timeout: 30_000` (Neon high latency).
- **Connection pooling:** via Prisma client + PostgreSQL; `REDIS_URL` optional with memory fallback.
- **External HTTP resilience:** circuit breaker with timeout/retries/backoff (`EXTERNAL_HTTP_*` env vars).
- **Performance indexes:** migration `0036_performance_indexes` adds composite indexes.
- **E2E perf spec:** `apps/api/test/performance.e2e.spec.ts` and `stress-coverage.e2e.spec.ts`.

## Acceptance criteria

- [ ] Load test executed at 5, 10, 20, and 30 concurrent users (or documented why not achievable in this environment).
- [ ] Average latency, P95, P99 recorded for login, dashboard, reads, writes.
- [ ] Error rate near 0% at 20 concurrent users.
- [ ] Memory and CPU usage within reasonable bounds.
- [ ] Database connection count stable (no leaks).
- [ ] No rate-limit false positives under normal load.
- [ ] Results documented in `docs/ERP-PERFORMANCE-REPORT.md`.
- [ ] Do not claim production readiness for 30 users without a real passing test.

## Testing requirements

- [ ] Run `apps/api/test/performance.e2e.spec.ts` and `apps/api/test/stress-coverage.e2e.spec.ts`.
- [ ] If a load-testing tool is available (k6/artillery/autocannon), run progressive concurrency tests.
- [ ] Record metrics in a structured format.

## Related skills

- `postgres-prisma` — query performance, indexes, connection pooling.
- `erp-architecture` — which endpoints are high-traffic.
- `nestjs-backend` — rate limiting and concurrency guards.
- `testing-qa` — how to run performance specs.