# UI and Design System Maintenance Roadmap

This is a forward-looking maintenance plan, not a project-status report. Verified completion and outstanding project-wide work belong in [CURRENT_STATUS.md](../CURRENT_STATUS.md).

## Design principles

1. Preserve existing workflows and business behavior.
2. Use the existing semantic tokens and shared components.
3. Keep API contracts, permissions, tenant/branch scoping, and financial rules unchanged during visual refactors.
4. Support Arabic RTL and English LTR, light and dark themes, and responsive layouts.
5. Prefer small, testable improvements over broad rewrites.
6. Do not introduce a product name, wordmark, or alternate identity without explicit owner approval.

## Existing foundation

The repository already contains:
- shared web primitives in `apps/web/components/ui.tsx`,
- an extended component layer in `apps/web/components/system.tsx`,
- semantic light/dark tokens in `apps/web/app/globals.css`,
- separate typography, color, iconography, and governance references,
- RTL-aware providers and navigation.

Use [CURRENT_COMPONENT_INVENTORY.md](CURRENT_COMPONENT_INVENTORY.md) as the source for component availability and known gaps.

## Prioritized maintenance backlog

| Priority | Area | Work | Acceptance evidence |
|---|---|---|---|
| High | Data tables | Add sorting, row selection, column visibility, and bulk actions only where API support and permissions exist | Tests for sorting/filtering/selection; no client-side sorting of paginated data |
| High | Accessibility | Recheck modal focus management, form labels, menus, drawers, and keyboard-only flows in a browser | Keyboard walkthrough and accessibility checks |
| Medium | Filtering | Add a searchable single-select and advanced filter builder where real pages need them | URL/query state remains compatible; API pagination remains authoritative |
| Medium | Component tests | Add a DOM test environment and focused tests for shared primitives | Stable component tests in CI |
| Medium | Adoption | Replace repeated bespoke UI with shared components one module at a time | Reduced duplication with unchanged route/API behavior |
| Medium | Tooling | Add a real ESLint/style-lint and formatter workflow; current workspace `lint` scripts alias `tsc --noEmit` | CI reports separate typecheck, lint, and format outcomes without a repository-wide unsafe rewrite |
| Medium | Visual regression | Review representative screens in RTL/LTR, light/dark, desktop/mobile | Recorded review evidence for changed screens |

## Safe implementation sequence

1. Inspect the target component and every call site.
2. Confirm the behavior can be expressed by existing API contracts and permission codes.
3. Extend shared components additively; keep existing props and exports compatible.
4. Add focused tests for the changed behavior.
5. Run workspace typecheck, tests, and production build.
6. Review RTL/LTR, light/dark, keyboard, and responsive behavior.
7. Update the component inventory and relevant technical reference.
8. Update the project status page only when a check or project-level limitation has actually changed.

## Out of scope unless separately approved

- Replacing the accounting engine or changing financial posting rules.
- Creating or changing backend endpoints.
- Changing authentication, authorization, tenant isolation, or branch scoping.
- Reworking database schema or committed migrations.
- Deploying to production or merging directly to `main`.
- Choosing a product name or final brand identity.
