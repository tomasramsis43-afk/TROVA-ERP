# ADR 0001 — Technology decisions

Status: accepted and implemented (see the current package manifests for exact patch versions).

| Area | Current choice | Reason |
|---|---|---|
| Language | TypeScript (strict) | One language across API, web, mobile and shared packages |
| Monorepo | npm workspaces | No extra tooling; shared packages consumed as workspace dependencies |
| API | NestJS 11 | Modular services, controllers, guards and dependency injection |
| Database | PostgreSQL 16 | Transactions, `NUMERIC` for money, and triggers for immutability |
| ORM | Prisma 5 | Typed queries and committed migrations; money columns use decimal database types |
| Money | decimal.js in `@erp/accounting-engine` | Avoid floating-point arithmetic in accounting calculations |
| Web | Next.js 16 + React 19 | App Router, Arabic/English UI, RTL and dark mode |
| Mobile | Expo 52 / React Native + SQLite | Offline-capable field application and local outbox |
| Cache / rate limiting | Redis (optional) | Shared rate-limit counters when configured; single-instance in-memory fallback |

## Accounting invariants

1. Every journal goes through `validateJournal` (balanced, no negative, one side per line).
2. Posted entries and their lines are immutable at database level (triggers in `apps/api/prisma/sql/immutability.sql`); corrections are reversal entries (`reversesId`).
3. `JournalEntry.idempotencyKey` is unique, so a retried or offline-synced operation cannot post twice.
4. `AuditLog` is append-only (trigger).

## Defaults

Base currency EGP; Arabic default locale with English supported; VAT disabled by default (setting `vat.enabled`, 14% rate when enabled).

Exact dependency versions are defined in the workspace `package.json` files and `package-lock.json`. Update this ADR when a technology choice changes, not for routine patch upgrades.
