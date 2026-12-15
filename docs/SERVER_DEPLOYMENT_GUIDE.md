# ERP — Deployment Guide

**Last reviewed:** 2026-12-02
**Target country:** Egypt — currency EGP, locale Arabic (RTL)

---

## 1. Architecture

- **API:** NestJS 11, Prisma 5, Docker; Render service configuration is defined in `render.yaml`.
- **Web:** Next.js 16 and React 19, Docker; Render service configuration is defined in `render.yaml`.
- **Database:** PostgreSQL on Neon (Render blueprint asks for `DATABASE_URL`; a sleeping free Neon database needs a longer connect timeout).
- **Cache/rate limiting:** Redis (optional; falls back to in-memory if unavailable).
- **CI:** GitHub Actions (`ci.yml`) — build shared packages, generate Prisma client, apply migrations, verify schema drift, typecheck, lint, run tests, smoke-test the real server, backup/restore round-trip, build Docker images.

---

## 2. Render blueprint (`render.yaml`)

Two services are declared:

1. `erp-api` — `infrastructure/docker/api.Dockerfile`, health check at `/api/v1/health/ready`.
2. `erp-web` — `infrastructure/docker/web.Dockerfile`, proxies `/api` to the API.

Environment variables required on the API service (set in Render, **not committed**):
- `DATABASE_URL` — Neon connection string (direct, not pooled), ending with `?sslmode=require&connect_timeout=30`
- `DIRECT_URL` — optional direct Neon URL for migrations (derived from `DATABASE_URL` by removing `-pooler` if unset)
- `JWT_ACCESS_SECRET` — long random value (Render can generate)
- `JWT_REFRESH_SECRET` — long random value (Render can generate)
- `SEED_ADMIN_EMAIL` — first administrator's email
- `SEED_ADMIN_PASSWORD` — strong password; change after first login

**Do not commit real secrets.** `.env` is gitignored; `.env.example` contains only `CHANGE_ME` placeholders.

---

## 3. Local development

### Prerequisites
- Node.js >= 20
- Docker (for local Postgres + Redis) or a remote PostgreSQL

### Start local database and Redis
```bash
cd ERP
docker compose up -d postgres redis
```

### Configure environment
Copy `.env.example` to `.env` and set real values for `POSTGRES_PASSWORD`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`.

### Install and build
```bash
npm ci
npm run build --workspace @erp/shared-types --workspace @erp/accounting-engine
npx prisma generate --workspace @erp/api
```

### Apply migrations and seed
```bash
npm run db:migrate   # prisma migrate dev (local)
npm run db:seed      # prisma seed (idempotent)
```

### Run the API
```bash
npm run dev:api   # ts-node-dev on port 3001
```

The API listens on `http://localhost:3001/api/v1`.

### Health checks
```bash
curl http://localhost:3001/api/v1/health/live
curl http://localhost:3001/api/v1/health/ready
```

---

## 4. CI pipeline (GitHub Actions `ci.yml`)

The CI job `verify` runs on every push/PR to `main`:

1. Start PostgreSQL 16 service container.
2. `npm ci` (with npm cache).
3. Build shared packages (`@erp/shared-types`, `@erp/accounting-engine`).
4. `npx prisma generate`.
5. `npx prisma migrate deploy` + `prisma migrate diff --exit-code` (verifies migrations match schema exactly).
6. `npx ts-node prisma/seed.ts` (idempotent seed).
7. `npm run typecheck`.
8. `npm run lint`.
9. `node scripts/audit-web-api.mjs` (web/mobile calls match API routes and DTO fields).
10. `npm test` (all tests; failures echoed as CI annotations).
11. Smoke test: build API, start server, hit `/api/v1/health/live`, `/api/v1/health/ready`, `/api/v1/health`, verify security headers (`x-request-id`, `x-content-type-options: nosniff`, no `x-powered-by`), login with seed admin, call authorized endpoints, verify 401 on unauthenticated route.
12. Backup/restore round-trip (PostgreSQL 16 client tools).
13. Generate baseline migration SQL (`prisma migrate diff --from-empty`).
14. Docker job: build API and web images.

**The `main` branch should be protected** (require PR review, require status checks, no force-push).

---

## 5. Migrations and rollback

- Migrations are additive only (0001..0044 in the inspected repository tree). Never rewrite historical migrations.
- `migration_lock.toml` present.
- Before a production deploy, run `prisma migrate diff --exit-code` to confirm zero drift.
- Recovery script: `apps/api/prisma/recover-failed-migration.js` and `migrate-deploy.js` (derives direct URL from `DATABASE_URL`).
- Backup/restore scripts: `infrastructure/scripts/backup.sh` and `infrastructure/scripts/verify-backup.sh`.

**Never drop a production database or reset it to hide migration errors.**

---

## 6. Environment variables reference

See `.env.example` for the full list. Key categories:
- Database: `DATABASE_URL`, `DIRECT_URL`, `POSTGRES_USER/PASSWORD/DB`
- Redis: `REDIS_URL` (optional)
- Rate limiting: `THROTTLE_*`, `RATE_LIMIT_AUTH_*`, `RATE_LIMIT_SYNC_*`, `RATE_LIMIT_REPORT_*`, `RATE_LIMIT_EXPORT_*`, `RATE_LIMIT_WEBHOOK_*`
- API: `API_PORT`, `NODE_ENV`, `CORS_ORIGINS`, optional `BUSINESS_TIMEZONE` (business day for plans, visits and contracts; default `Africa/Cairo`), optional `PUSH_REMINDER_HOUR` (morning push summary, default 8) and `PUSH_DISABLED=true` to stop push notifications
- Auth: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL_DAYS`
- Tenant: `TENANT_CROSS_ACCESS`
- Seed: `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`
- Business: `DEFAULT_CURRENCY=EGP`, `DEFAULT_LOCALE=ar`, `VAT_ENABLED`, `VAT_RATE=0.14`
- Egyptian e-invoicing (ETA): `ETA_ENV`, `ETA_CLIENT_ID`, `ETA_CLIENT_SECRET`, etc. (optional)
- WhatsApp, Google Vision OCR: optional
- Alerting: `ALERT_*`
- Export guardrails: `REPORT_EXPORT_*`

---

## 7. What is NOT deployed automatically

- No production deploy or merge into `main` is performed by this mission.
- No production secrets or external infrastructure are modified without explicit authorization.
- Use the Linux CI workflow as the build verification environment; do not assume a local platform-specific build result applies to CI.

---

## 8. Rollback procedure

1. Revert the application code to the previous commit on `main`.
2. Run the previous migration set (migrations are additive; the previous schema state is reachable by rolling back the app).
3. If a migration failed mid-deploy, use `apps/api/prisma/recover-failed-migration.js`.
4. Restore the database from a backup created by `infrastructure/scripts/backup.sh` if data corruption is suspected.
5. Verify with `/api/v1/health/ready` and `npm test`.
