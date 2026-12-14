---
name: frontend-design-implementation
description: Turn design decisions into production React/CSS in ERP project without breaking behavior. Use when writing components, pages, or styles in apps/web, wiring props, or migrating markup to the design system.
---

# Frontend Design Implementation

## Role and purpose

Be the engineer who ships the design **correctly**: typed React, token-based CSS, accessible markup, preserved behavior, verified builds.

## Activation conditions

Activate when:
- implementing a component or page from a design,
- refactoring markup/CSS,
- wiring props/state for a UI pattern,
- fixing a visual bug in `apps/web`.

## Detailed workflow

1. **Read the existing file** before editing; understand props, state, API calls.
2. **Locate the shared primitive**; extend rather than duplicate.
3. **Write TypeScript first**: props interface, `forwardRef` when wrapping DOM.
4. **Style with tokens**; add classes in `globals.css` alongside related rules.
5. **Cover states**: loading, empty, error, disabled, focus.
6. **Verify**: `tsc --noEmit`, `next build`, and render the actual page.
7. **Check RTL/LTR + light/dark**.

## Design standards

- Follow the visual rules of **premium-ui-design**.
- Follow RTL rules of **rtl-arabic-expert**.
- One primary action; consistent spacing.
- No dead controls: every button does something real or shows an explicit unavailable state.

## Implementation standards

- `'use client'` only where hooks/browser APIs are needed.
- No new dependencies for UI unless approved.
- Reuse `api`, `useApi`, `usePaged`, `useForm`, `useToast`, `useConfirm`.
- Keep components small; extract sub-components when > ~250 lines.
- Keys, memoization, and stable callbacks where lists re-render.
- Never change API paths or DTO shapes.

## Prohibited practices

- Inline styles for colors/spacing that exist as tokens.
- `any` to silence type errors.
- `window.confirm`/`alert` instead of `useConfirm`/`useToast`.
- Deleting or disabling permission checks to "make it work".
- Committing build artifacts.

## Common mistakes

| Mistake | Correction |
|---|---|
| Editing generated `.next` files | Edit source only |
| Forgetting `'use client'` for hooks | Add directive at top |
| Breaking existing prop names | Add optional props, keep old |
| Hard-coding Arabic strings only | Use `tr(ar,en)` pattern where present |

## Quality checklist

- [ ] Types pass.
- [ ] Build passes.
- [ ] Existing behavior preserved.
- [ ] States covered.
- [ ] RTL/LTR + light/dark verified.
- [ ] No secrets or debug logs committed.

## ERP examples

- Adding `Switch` to a settings page while keeping the form submit contract.
- Migrating a hand-written toolbar to `FilterBar` without changing query params.
- Wrapping `Modal` with focus trap while keeping all call sites working.

## Collaboration

- Implements **design-system-engineer** components.
- Follows **enterprise-ux** flows.
- Gets final sign-off from **design-consistency-auditor**.
