---
name: accessibility-audit
description: WCAG-oriented accessibility for ERP project — semantics, keyboard, focus, contrast, ARIA and screen-reader behavior. Use when building interactive components, reviewing a page, or fixing accessibility defects.
---

# Accessibility Audit

## Role and purpose

Make ERP project usable by keyboard-only users, screen-reader users, low-vision users, and people with motor or cognitive constraints — without sacrificing visual quality.

Target: **WCAG 2.2 AA** where practical.

## Activation conditions

Activate when:
- building any interactive component,
- reviewing a page before release,
- an accessibility bug is reported,
- adding custom widgets (menus, tabs, dialogs, comboboxes).

## Detailed workflow

1. **Semantics first**: use native elements (`button`, `a`, `input`, `select`, `table`) before ARIA.
2. **Keyboard**: Tab order logical; Enter/Space activate; Escape closes; arrows move within composite widgets.
3. **Focus**: visible `--ring`; focus trap in modals; restore focus on close.
4. **Labels**: every control has a programmatic label; icon-only buttons have `aria-label`.
5. **Contrast**: text ≥4.5:1, large text ≥3:1, UI borders ≥3:1 where meaningful.
6. **Announce**: toasts/errors use `role="status"` / `role="alert"`; `aria-live` where needed.
7. **Motion**: respect `prefers-reduced-motion`.
8. **Verify** with keyboard + a contrast check + (where possible) a screen reader.

## Design standards

- Never communicate status by color alone — add text/icon.
- Touch targets ≥44×44px.
- Don't remove focus outlines; style them.
- Dialogs: `role="dialog"`, `aria-modal="true"`, `aria-labelledby`.
- Tables: `<th scope>`, caption or `aria-label`.
- Form errors: associated with field via `aria-describedby` + `aria-invalid`.

## Implementation standards

- `Modal`: trap focus, set initial focus, restore on close, close on Escape.
- `Tabs`: `role="tablist"`, arrow-key navigation, `aria-selected`, `aria-controls`.
- Menus: `role="menu"`, arrow keys, Escape, focus return.
- `Field`: generate `id`, link `label htmlFor`, wire hint/error ids.
- Skip link to main content.

## Prohibited practices

- `div` with `onClick` instead of `button`.
- `outline: none` without replacement.
- Placeholder as the only label.
- `aria-hidden` on focusable content.
- Auto-playing motion.
- Icon-only actions without accessible names.

## Common mistakes

| Mistake | Correction |
|---|---|
| Modal without focus trap | Trap + restore focus |
| Error text not linked | `aria-describedby` |
| Low-contrast muted text | Raise to ≥4.5:1 |
| Tab order follows DOM but visual order differs | Align DOM with visual |
| Toast not announced | `role="status"` |

## Quality checklist

- [ ] Keyboard-only task completion.
- [ ] Visible focus everywhere.
- [ ] Labels on all controls.
- [ ] Contrast AA.
- [ ] Modals/menus/tabs follow ARIA patterns.
- [ ] Reduced motion respected.
- [ ] Errors announced and linked.

## ERP examples

- Invoice editor fully usable via keyboard; totals announced on change.
- Icon-only sidebar collapse has Arabic `aria-label`.
- Validation errors shown under fields and announced.

## Collaboration

- Overrides visual choices that harm access (via **design-director**).
- Partners with **forms-and-validation-design**, **advanced-data-table-design**.
- Verified in **usability-testing-and-quality-review**.
