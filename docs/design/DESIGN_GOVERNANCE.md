# Design System Governance

> Authority: `design-director`. Mechanics: `design-system-engineer`.
> This document defines how design decisions are made, recorded, and enforced.

---

## 1. Single sources of truth

| Concern | Source |
|---|---|
| Visual tokens | `apps/web/app/globals.css` (`:root`, `:root[data-theme='dark']`) |
| Typography | `apps/web/app/fonts.css` + `docs/design/TYPOGRAPHY.md` |
| Brand | `docs/design/BRAND_GUIDE.md` |
| Components | `apps/web/components/ui.tsx` + `apps/web/components/system.tsx` |
| Navigation | `apps/web/components/AppShell.tsx` (`NAV`) |
| Formatting | `apps/web/lib/format.ts` |
| Agent rules | `AGENTS.md` |

If two sources disagree, the CSS tokens win for values, the design-director wins for intent.

---

## 2. Decision classes

| Class | Examples | Who decides | Record required |
|---|---|---|---|
| **Token** | new color, radius, shadow, duration | design-system-engineer + design-director | Yes — token table |
| **Component** | new primitive or variant | design-system-engineer | Yes — component registry |
| **Pattern** | page structure, chart choice, form layout | design-director | Yes — pattern note |
| **Page** | layout of one screen using existing system | frontend-design-implementation | No |
| **Brand** | logo, name, palette shift | design-director | Yes — brand guide |

---

## 3. Token policy

- Tokens are **semantic** (`--primary`, `--surface-2`), never value-named (`--blue-500`).
- Every token must exist in **light and dark** (plus system fallback).
- Adding a token requires a use case that no existing token covers.
- Removing/renaming a token requires a migration of every usage.
- Raw hex is allowed only:
  1. inside `:root` / dark blocks,
  2. for native `<select>` option colors,
  3. in print templates (isolated documents).

### Current token groups

`color` (bg, card, text, sub, line, primary, accent, ok, warn, danger, side) ·
`surface/elevation` (shadow-sm/md/lg) ·
`radius` (r-xs…r-xl) ·
`motion` (dur-fast, dur, ease) ·
`focus` (ring) ·
`gradient` (grad, grad-hover).

---

## 4. Component policy

- New components are **additive**; existing exports and props never break.
- Every component supports:
  - `className` + rest props,
  - light/dark,
  - RTL/LTR,
  - keyboard operation,
  - disabled/loading/error where relevant.
- Components must be used by at least one real page before being considered stable.
- No copy-pasted UI: if a pattern appears twice, extract it.

### Component registry

Current primitives live in `apps/web/components/ui.tsx`; the extended design-system layer lives in `apps/web/components/system.tsx`. Both are documented in `docs/design/CURRENT_COMPONENT_INVENTORY.md`; new components must be added there in the same change.

---

## 5. Visual invariants (non-negotiable)

1. One primary action per view.
2. Solid `--primary-fill` reserved for the primary action and active navigation (no gradients).
3. Cards: radius `--r` (12px), `--card`, `--shadow-sm`, `1px var(--line)`.
4. Navigation: a floating bottom dock (search, permission-filtered shortcuts, «الكل» / All) on every screen size; the full menu is an on-demand drawer (light `--side` surface, radius `--r`, up to 260px) that closes on Escape, backdrop, or navigation.
5. Numeric data: mono, tabular, LTR, end-aligned.
6. Text contrast ≥ 4.5:1.
7. Focus ring always visible.
8. Motion 140–220ms, reduced-motion respected.
9. No color-only status.
10. No dead controls.

---

## 6. Change process

1. **Propose** — state the class of decision and the problem.
2. **Check** — search existing tokens/components first.
3. **Implement** — smallest change; preserve behavior.
4. **Verify** — typecheck + build + visual check (light/dark/RTL/responsive).
5. **Record** — update the component registry and decision log.
6. **Review** — run `DESIGN_REVIEW_CHECKLIST.md`.

---

## 7. Decision log

| Date | Decision | Class | Rationale | By |
|---|---|---|---|---|
| 2026-12-02 | Keep FTC2 Blue as canonical theme | Brand | User decision; existing investment | design-director |
| 2026-12-02 | Copper/ivory/charcoal documented as optional only | Brand | Avoid dual identity | design-director |
| 2026-12-02 | Additive component strategy (no rewrite) | Component | Preserve 55 routes and behavior | design-system-engineer |
| 2026-12-02 | Native `<select>` retained; searchable wrapper added | Component | Mobile ergonomics + a11y | design-system-engineer |

---

## 8. Enforcement

- `design-consistency-auditor` audits before merge.
- CI (`typecheck`, build, tests) is the technical gate.
- PRs that add raw colors, duplicate components, or remove permission checks should be rejected.
- The design-director can block a change that fragments the system.

---

## 9. Exceptions

Exceptions must be:
- scoped (one file/one screen),
- justified (technical constraint),
- time-boxed (follow-up recorded),
- documented here.

| File | Exception | Reason | Follow-up |
|---|---|---|---|
| `globals.css` `<select>` options | literal hex | native popup ignores CSS vars | none |
| `PrintTemplates.tsx` | standalone styles | print isolation | none |
