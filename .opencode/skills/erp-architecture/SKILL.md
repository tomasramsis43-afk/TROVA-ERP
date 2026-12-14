# erp-architecture

**Domain:** Complete ERP architecture, module integration, business workflows and system boundaries.

## When to use

Use this skill when you need to understand or change how ERP modules connect, where system boundaries lie, or how business workflows flow across modules. This is the reference skill for the overall system shape; all other skills operate inside the boundaries it defines.

## System overview (from actual code)

- **Monorepo** with npm workspaces: `apps/api` (NestJS 10), `apps/web` (Next.js 14), `apps/mobile` (Expo), `packages/accounting-engine`, `packages/shared-types`.
- **API entrypoint:** `apps/api/src/main.ts` — creates the NestJS app, sets `trust proxy`, assigns `x-request-id`, enables Helmet/compression/CORS, sets global prefix `api/v1`, registers global `ValidationPipe` (whitelist, forbidNonWhitelisted, transform) and `AllExceptionsFilter`. Swagger only in non-production.
- **AppModule:** `apps/api/src/app.module.ts` — registers 27 NestJS modules plus `HealthController`. Global APP_GUARD order: `PreAuthRateLimitGuard` → `JwtAuthGuard` → `PostAuthRateLimitGuard` → `ResourceScopeGuard` → `PermissionsGuard`. Global APP_INTERCEPTOR order: `RequestContextInterceptor` → `RequestLoggingInterceptor` → `TenantContextInterceptor` → `CacheInterceptor`.
- **Database:** PostgreSQL 16 via Prisma 5.22. `apps/api/prisma/schema.prisma` is the single source of truth. Multi-tenancy via `organizationId` (`dbgenerated("default_org_id())`) on every business table; Prisma middleware in `PrismaService` enforces tenant/branch scoping on every read/write.
- **Modules (from app.module.ts):** Infra, Prisma, Common, Audit, Auth, Branches, Users, Accounting, Catalog, Warehouses, Organizations, Ai, Ecommerce, WhatsApp, Portal, Eta, Inventory, Parties, Sales, Purchases, Treasury, Routes, Vehicles, Representatives, Reports, Hr, Sync, Admin.

## Core architectural rules (from code)

1. **Tenant isolation is enforced at the DB layer.** `PrismaService.$use` middleware appends `organizationId` to all reads and stamps it on all creates. Branch users are confined to their branch's warehouses via `branchWhere()`. Never bypass this except explicitly through `TenantContextInterceptor` with `x-tenant-mode: all` for SYSTEM_ADMIN.
2. **Posted financial records are immutable.** `JournalEntry.status = POSTED` is protected; corrections use reversal entries (`JournalEntry.reversesId`). Stock movements are append-only (`StockMovement`) — never modify historical rows.
3. **Money is Decimal.** All monetary fields use `@db.Decimal(18, 2)` or `@db.Decimal(18, 4)` — never floating point. `accounting-engine` uses `decimal.js`.
4. **Idempotency everywhere.** Documents that move money or stock carry `idempotencyKey` (`@unique`) so offline retries never duplicate postings.
5. **Guards enforce authorization backend-first.** Frontend may hide buttons, but every route is protected by `PermissionsGuard` / `ResourceScopeGuard` on the API.

## Module boundaries and integration points

| Module | Owns | Integrates with |
|--------|------|-----------------|
| Accounting | Chart of accounts, journal entries, GL, reports | Treasury (vouchers → journal entries), Inventory (stock movements → GL), HR (payroll → GL) |
| Treasury | Cashboxes, bank accounts, vouchers, cheques | Accounting (each voucher posts a journal entry) |
| Inventory | Products, warehouses, stock movements, layers | Sales/Purchases (invoices create movements), Accounting |
| Sales | Sales invoices, orders | Inventory (issues), Treasury (receipts), Accounting |
| Purchases | Purchase invoices, orders | Inventory (receipts), Treasury (payments), Accounting |
| Hr | Employees, attendance, leave, payroll | Accounting (payroll → GL), Treasury (advances → vouchers) |
| Auth/Users/RBAC | Users, roles, permissions | All modules (guards) |
| Sync | Offline sync operations | All modules (idempotent replay) |

## Acceptance criteria

Before considering any architecture change complete:

- [ ] The change does not break an existing module boundary; integration points still work.
- [ ] Tenant isolation (`organizationId`) is preserved on every new table/field.
- [ ] Monetary fields use `Decimal` type, never `Float`/`Real`/`Double`.
- [ ] Any document that moves money or stock has an `idempotencyKey`.
- [ ] Posted entries can only be corrected by reversal, never by direct update.
- [ ] Backend authorization (`PermissionsGuard`/`ResourceScopeGuard`) covers every new route.
- [ ] The skill does not duplicate instructions found in `nestjs-backend`, `postgres-prisma`, or domain skills.

## Testing requirements

- [ ] Run `npm run typecheck` in the workspace root and in `apps/api`.
- [ ] Run relevant E2E specs under `apps/api/test/` (e.g. `tenant-isolation.e2e.spec.ts`, `ledger-integrity.e2e.spec.ts`).
- [ ] Verify that Prisma migrations produce exactly the schema (`prisma migrate diff --exit-code`).

## Related skills

- `nestjs-backend` — how controllers/services/guards are built inside a module.
- `postgres-prisma` — schema, migrations, indexes, tenant scoping.
- `rbac-security` — authentication and authorization model.
- `accounting-finance`, `treasury-banking`, `inventory-warehouse`, `hr-management` — domain modules.