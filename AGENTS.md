# AGENTS.md — Repository guide

This repository contains an ERP monorepo with a Next.js web application, NestJS API, Expo mobile application, Electron desktop wrapper, and shared TypeScript packages.

**The product name is TROVA ERP**, selected by the owner on 2026-12-14. Use exactly this name; do not invent, abbreviate differently, or substitute another product/brand name. Internal package scopes (`@erp/*`) and database names keep their technical names.

All agents must follow these rules and the maintained technical/design documentation.

## 1. Non-negotiable engineering rules

1. Preserve working functionality, auth, RBAC, accounting invariants, inventory valuation, treasury, HR, PWA, mobile sync, and print output.
2. Do not change API routes, DTO contracts, or response shapes unless the task explicitly requires it and all clients are updated together.
3. Never use mock data in production screens. Missing endpoints must produce explicit unavailable/empty states.
4. Never bypass backend authorization, organization isolation, or branch scoping.
5. Never commit secrets, real credentials, access tokens, or production data.
6. Never run destructive database operations or modify committed migrations without explicit approval.
7. Never deploy or merge into `main` without explicit approval.
8. No decorative dead controls: every action must work or clearly state why it is unavailable.
9. RTL first: use logical CSS properties and test Arabic and English layouts.
10. Do not commit generated build artifacts, caches, or local environment files.
11. Verify before claiming completion. Report exact checks run and their results.

## 2. Repository map

```
apps/api                     NestJS API, Prisma schema and migrations
apps/web                     Next.js App Router web application
apps/mobile                  Expo / React Native field application
desktop                      Electron desktop wrapper
packages/accounting-engine   Decimal arithmetic and journal invariants
packages/shared-types       Shared permissions and types
infrastructure               Docker, deployment, backup and restore scripts
scripts                      Repository audits and maintenance scripts
docs                         Maintained technical and operational references
.opencode/skills             Focused agent skills
.github/workflows            CI and build workflows
```

Key web locations:
- `apps/web/app/(app)/` — authenticated application routes
- `apps/web/app/login` and `reset-password` — public routes
- `apps/web/app/api/` — same-origin auth and API proxy routes
- `apps/web/components/` — shared UI components
- `apps/web/lib/` — API, hooks, and formatting helpers
- `apps/web/app/globals.css` — design tokens and component styles
- `apps/web/app/fonts.css` — self-hosted fonts

## 3. Design-system rules

- Use semantic CSS tokens; do not add raw colors outside approved token/print/native-option exceptions.
- Reuse shared components; do not duplicate UI patterns across pages.
- Support hover, focus, disabled, loading, empty, and error states.
- Prefer native semantics, visible focus, labels, keyboard support, and reduced-motion support.
- Format amounts, quantities, and dates through shared formatters/components.
- Keep Arabic RTL and English LTR correct; use logical layout properties.
- Keep visual changes separate from business logic and authorization changes.

The current visual reference is documented in `docs/design/BRAND_GUIDE.md`; component rules are in `docs/design/DESIGN_GOVERNANCE.md`.

## 4. Agent skills

Skills live in `.opencode/skills/<name>/SKILL.md` and are indexed in `.opencode/skills/README.md`.

Load only the narrowest skill set required for the task. Do not load every skill by default.

## 5. Workflow for changes

1. Check `git status`; never overwrite uncommitted user work.
2. Work on a dedicated branch for non-trivial changes; do not commit directly to `main`.
3. Read the target code and its callers before editing.
4. Make the smallest coherent change and preserve backward compatibility.
5. Update only documentation affected by the change.
6. Run relevant type checks, lint, tests, and builds.
7. Review the final diff for generated files, secrets, API changes, migrations, and unrelated edits.
8. Report changed files, verification results, and remaining risks.

## 6. Verification commands

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run audit:web-api
npm run build
```

API end-to-end tests require a disposable PostgreSQL database and generated Prisma client. Use the CI workflow as the source of truth for the complete integration sequence. Never point test or migration commands at production.

For focused changes, run the smallest relevant workspace checks first, then the full CI-equivalent suite when practical.

## 7. Documentation policy

- `README.md` — repository overview and developer setup.
- `docs/CURRENT_STATUS.md` — single maintained project status and verified checks.
- `docs/KNOWN_LIMITATIONS.md` — current known limitations.
- `docs/architecture/` — architecture decisions and [repository structure](docs/architecture/REPOSITORY_STRUCTURE.md).
- `docs/accounting/` — accounting rules.
- `docs/operations/` — operational runbooks.
- `docs/SERVER_DEPLOYMENT_GUIDE.md` and `docs/MOBILE_RELEASE_GUIDE.md` — deployment and release procedures.
- `docs/design/` — design-system references and review checklist.

Do not recreate point-in-time audit/progress reports that duplicate the status page. Keep documentation links valid and remove stale references when files are retired. Never claim a check passed unless it was actually run.
