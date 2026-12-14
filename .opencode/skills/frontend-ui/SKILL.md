# frontend-ui

**Domain:** Professional interfaces, accessibility, responsive layouts, forms, tables, RTL and Arabic UX.

## When to use

Use this skill when creating or modifying pages, components, forms, tables, navigation, or any user-facing UI in `apps/web` (Next.js 14) or `apps/mobile` (Expo).

## Actual implementation (from code)

- **Framework:** Next.js 16.4.6, React 19.3.1, App Router.
- **RTL/Arabic:** `apps/web/app/layout.tsx` uses `<html lang="ar" dir="rtl">`. Theme color `#2f6bff`. Page metadata contains Arabic.
> **Note:** This skill predates the ERP project design system. For visual/UI decisions prefer the 20 design skills in `.opencode/skills/README.md`; treat this file as domain context only.
- **Pages:** `app/(app)/` contains module folders: accounting, admin, ai, branches, catalog, commission-rules, customers, dashboard, ecommerce, hr, inventory, portal, pos, products, purchases, reports, representatives, routes, sales, suppliers, treasury, vehicles, warehouses. Plus `app/login/page.tsx`, `app/reset-password/page.tsx`.
- **API routes:** `app/api/auth/login`, `app/api/auth/logout`, `app/api/auth/reset-password`, `app/api/proxy/[...path]` (proxy to backend API).
- **Components:** `apps/web/components/` (Providers, PwaRegister, etc.).
- **Mobile:** `apps/mobile/` — Expo, `App.tsx`, `app.config.js`, `eas.json`, `core/catalogSync.ts`, `db/database.ts` (offline sync).
- **No UI component library installed** in `apps/web/package.json` (only `next`, `react`, `react-dom`). Custom components only.

## UI rules

1. **RTL first:** `dir="rtl"`, `lang="ar"`. All layouts, forms, tables must work right-to-left.
2. **Arabic language:** default locale `ar` (`DEFAULT_LOCALE=ar` in `.env.example`).
3. **Every visible action must work:** a button without a backend implementation must show a documented "unavailable" state, not silently fail.
4. **Loading and error states:** all async actions show loading; failures show user-friendly Arabic messages.
5. **Search and filters, pagination:** tables must support search, filtering, and pagination.
6. **Mobile responsiveness:** pages must be usable on mobile (the system targets field representatives too).
7. **Do not redesign working pages without a real reason.**

## Acceptance criteria

- [ ] All pages render with `dir="rtl" lang="ar"`.
- [ ] Forms have client validation and server error display.
- [ ] Tables support search, filters, pagination.
- [ ] Loading states shown for all async actions.
- [ ] Error states shown in Arabic for failed actions.
- [ ] Every button either has a working implementation or an explicit unavailable state.
- [ ] Mobile-responsive layouts.
- [ ] No broken links/navigation.
- [ ] `npm run build` passes in `apps/web`.
- [ ] `npm run typecheck` passes in `apps/web`.

## Testing requirements

- [ ] Run `npm run build` and `npm run typecheck` in `apps/web`.
- [ ] Run `npm test` in `apps/web` (Jest).
- [ ] Manually verify key pages load (login, dashboard, inventory, accounting).

## Related skills

- `erp-architecture` — which modules have UI pages.
- `nestjs-backend` — API routes the frontend calls.
- `egypt-localization` — Arabic, RTL, date formats, EGP.
- `testing-qa` — frontend tests.
- `performance-audit` — page load performance.