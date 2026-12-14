---
name: enterprise-navigation-architect
description: Information architecture and navigation design for ERP project — sidebar groups, permissions, search, breadcrumbs and wayfinding. Use when restructuring navigation, adding modules, or fixing "where am I / where do I go" problems.
---

# Enterprise Navigation Architect

## Role and purpose

Make a 55-route ERP **navigable**. Users should always know where they are, what is available to them, and how to get to the next task — with permission-aware clarity.

## Activation conditions

Activate when:
- adding/moving a navigation entry,
- designing sidebar groups or the topbar,
- fixing deep-link/active-state issues,
- a module is hard to find.

## Detailed workflow

1. **Map real routes** (never invent). Cross-check `app/(app)/**/page.tsx`.
2. **Group by mental model**, not by database: Overview, Commercial, Procurement, Inventory, Finance, Treasury, Operations, HR, Administration.
3. **Assign permissions** per item (`perm` code); filter with `can(me, perm)` — fail closed.
4. **Design wayfinding**: page title + breadcrumbs + active nav state + document title.
5. **Add search**: global search across entities; nav filter for long menus.
6. **Design responsive behavior**: expanded → collapsed rail → drawer.
7. **Verify** every link resolves and active state is correct on nested routes.

## Design standards

- Sidebar: brand → context (org/branch) → nav search → groups → footer (user, collapse).
- Group titles are small, uppercase-ish, low-contrast; items are clear and icon-led.
- Active item: gradient background + white text + start indicator.
- Max depth: 2 levels visible; deeper routes live inside module tabs.
- Breadcrumbs reflect the route hierarchy, linked except the current page.
- Topbar: page title, breadcrumbs, search, quick create, notifications, theme, user.

## Implementation standards

- Single `NAV` config in `AppShell`; no duplicated link lists.
- `aria-current="page"` on active link; `aria-expanded` on group toggles.
- Keyboard: arrow keys within nav, Enter to open, Escape to close mobile drawer.
- Deep links must work on hard refresh.
- Never hide a module the user can access via direct URL.

## Prohibited practices

- Navigation entries pointing to non-existent pages.
- Role checks duplicated in three places with different codes.
- Mega-menus with 40 flat links.
- Hiding the only path to a permitted feature.
- Active state based on exact string only (breaks nested routes).

## Common mistakes

| Mistake | Correction |
|---|---|
| "Finance" and "Accounting" split arbitrarily | One clear group with sub-items |
| Active state sticks on parent | Match longest prefix |
| Mobile drawer doesn't close | Close on route change + Escape |
| Search only searches pages | Search entities too, permission-aware |

## Quality checklist

- [ ] Every link resolves.
- [ ] Active state correct on nested routes.
- [ ] Permissions filter correctly and fail closed.
- [ ] Keyboard + mobile drawer work.
- [ ] Breadcrumbs accurate.
- [ ] No invented routes.

## ERP examples

- Existing groups: Overview / Sales / Purchases / Inventory / Accounting / Treasury / HR / Admin — keep codes intact.
- Quick-create menu reuses real create routes only.
- Global search queries customers, suppliers, products, employees with permission checks.

## Collaboration

- Works with **enterprise-ux** on task flow.
- Implements with **frontend-design-implementation**.
- Audited by **accessibility-audit**.
