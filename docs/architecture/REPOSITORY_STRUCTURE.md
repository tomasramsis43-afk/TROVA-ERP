# Repository Structure and Maintenance Boundaries

This document is the map for navigating the monorepo. It describes the current layout and the responsibilities of each area; it is not permission to move or rename files without checking imports, build configuration, deployment files, and CI.

## Top-level layout

| Path | Responsibility | Maintenance notes |
|---|---|---|
| `apps/api` | NestJS API, business modules, Prisma schema and migrations | Backend is authoritative for validation, permissions, tenant/branch scope, and financial posting |
| `apps/web` | Next.js web application | Route segments live under `app/`; shared UI and data helpers live under `components/` and `lib/` |
| `apps/mobile` | Expo / React Native field application | Application source is under `src/`; `app.json` plus `app.config.js` define the Expo build. The early prototype is kept only as design reference at `docs/design/prototypes/mobile-phase1.html` |
| `desktop` | Electron desktop wrapper | Separate package with its own `package.json` and lockfile; it is not part of the root npm workspaces |
| `packages/accounting-engine` | Decimal arithmetic and journal invariants | Keep financial calculations deterministic; do not use JS floating-point arithmetic for money |
| `packages/shared-types` | Shared permissions and types | Keep API/web/mobile contracts aligned |
| `infrastructure` | Dockerfiles, deployment and backup/restore scripts | Treat production operations as controlled, approval-gated actions |
| `scripts` | Repository-level maintenance and consistency checks | Keep scripts deterministic and document their inputs/outputs |
| `.github/workflows` | CI and build automation | CI is the source of truth for integrated verification |
| `.opencode/skills` | Focused agent instructions | Keep the canonical index at `.opencode/skills/README.md` |
| `docs` | Maintained technical, design, and operational documentation | `docs/CURRENT_STATUS.md` is the single project-status page |

## API organization

- `apps/api/src/modules/<domain>/` groups API code by business domain (for example accounting, inventory, sales, purchases, treasury, HR, and reports).
- Current domain module directories: `accounting`, `admin`, `ai`, `audit`, `auth`, `branches`, `catalog`, `ecommerce`, `eta`, `health`, `hr`, `inventory`, `organizations`, `parties`, `portal`, `purchases`, `reports`, `representatives`, `routes`, `sales`, `sync`, `treasury`, `users`, `vehicles`, `warehouses`, and `whatsapp`.
- Controllers define HTTP entry points; services own domain operations; DTOs define validated request contracts.
- Tests use `*.spec.ts` and are kept near the behavior they cover or in the API test tree for end-to-end coverage.
- `apps/api/src/common`, `config`, `database`, `infra`, and `types` hold cross-cutting infrastructure rather than domain-specific business logic.
- `apps/api/prisma/schema.prisma` is the Prisma schema. `apps/api/prisma/migrations/` contains ordered, committed migrations. Add a new migration; never edit, delete, renumber, or reorder an already-applied migration.
- `apps/api/prisma/sql/` contains database-level SQL objects such as integrity/immutability rules. Review migration and schema drift in CI.

## Web organization

- `apps/web/app/(app)/<module>/` contains authenticated route groups. Current groups include accounting, admin, AI, branches, catalog, commission rules, customers, dashboard, e-commerce, HR, inventory, portal, POS, products, purchases, reports, representatives, routes, sales, suppliers, treasury, vehicles, and warehouses.
- `apps/web/app/api/` contains same-origin auth and proxy endpoints.
- `apps/web/components/` contains shared UI and larger feature components. Prefer extending shared primitives over duplicating markup.
- `apps/web/lib/` contains API clients, hooks, formatting, localization, and shared frontend behavior.
- `apps/web/app/globals.css` and `fonts.css` are the main style/token and font sources.
- Preserve route paths and API contracts when moving components. A visual refactor must not alter permissions or server-side validation.

## Mobile organization

- `apps/mobile/src/api/` contains API client code.
- `apps/mobile/src/core/` contains reusable domain logic and unit tests.
- `apps/mobile/src/db/` owns local persistence and SQLite behavior.
- `apps/mobile/src/sync/` owns synchronization flows.
- `apps/mobile/src/screens/` contains application screens.
- `apps/mobile/src/components/` contains reusable UI components.
- Keep offline behavior, idempotency, and persistence guarantees intact when refactoring.

## Shared packages and desktop

- The root npm workspaces include `apps/*` and `packages/*`; the Electron `desktop/` package is intentionally managed separately.
- Build shared packages before API consumers when a local workflow requires compiled package output.
- Do not duplicate accounting-engine logic in the API, web, or mobile applications.

## Large-file refactoring candidates

The following files are large in the inspected snapshot. This is a maintainability observation, not a claim that the files are defective. Split them only in focused changes with call-site review and regression tests.

| File | Approx. lines | Safe direction |
|---|---:|---|
| `apps/web/app/(app)/reports/page.tsx` | 1,044 | Split report-family views and local helpers into feature components while keeping route and query behavior unchanged |
| `apps/web/app/(app)/treasury/page.tsx` | 1,099 | Extract existing accounts, vouchers, cheques, and reconciliation tabs into focused files |
| `apps/web/app/(app)/admin/page.tsx` | 1,016 | Extract company, users, roles, settings, periods, and audit tabs |
| `apps/web/components/InvoicePage.tsx` | 1,095 | High-risk financial UI; extract presentational pieces first and preserve totals, posting, and cancellation contracts |
| `apps/web/components/HrExtras.tsx` | 821 | Separate department, shifts, attendance, leave, vacancies, reviews, promotions, documents, and payslip screens |

Do not split these files as one bulk refactor. For each candidate, extract one cohesive feature, run its tests and web typecheck/build, then continue. Financial invoice code requires regression coverage for totals, taxes, posting, reversal, and print output before and after the refactor.

## Naming and placement conventions

- Follow the existing domain folder before creating a new top-level module.
- Follow the root `.editorconfig` for UTF-8, LF line endings, final newlines, and indentation; preserve Markdown hard line breaks.
- API files follow established suffixes such as `.controller.ts`, `.service.ts`, `.dto.ts`, and `.spec.ts`.
- Keep tests beside the source when practical; end-to-end tests belong in the established API test structure.
- Use descriptive, domain-oriented names. Avoid generic names such as `utils2`, `helpers-new`, or `misc`.
- Do not introduce new root folders for one-off files. Place them in the existing domain or infrastructure area.
- Generated output, caches, build metadata, local environment files, and backups must remain ignored and untracked.

## Change safety checklist

Before moving or splitting files:

1. Search all imports, dynamic imports, route references, test references, Docker COPY paths, CI paths, and deployment configuration.
2. Confirm whether the file is generated, consumed by a build, or referenced by a release workflow.
3. Move related tests and update path aliases/configuration in the same change.
4. Run affected workspace checks, then the root CI-equivalent checks.
5. Review the diff for accidental schema, API, permission, or business-logic changes.

Do not reorganize Prisma migrations, financial records, audit history, or production data as a cosmetic cleanup.
