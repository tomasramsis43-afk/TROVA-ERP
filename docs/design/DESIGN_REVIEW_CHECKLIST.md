# Design Review Checklist

Use before merging any visual/UI change. A reviewer marks each item pass / fail / n/a with evidence.

---

## 1. Brand & visual system

- [ ] Uses design tokens; no raw hex outside allowed exceptions.
- [ ] Radius from the scale (`--r-xs…--r-xl`).
- [ ] Shadow from `--shadow-sm/--shadow/--shadow-lg`.
- [ ] One primary action per view.
- [ ] Gradient only on primary action / active nav.
- [ ] Cards consistent with `.card` conventions.
- [ ] Typography follows the scale; no more than 3 weights per view.
- [ ] Icons consistent in style and size.

## 2. Layout & hierarchy

- [ ] Page title → section → content hierarchy is obvious.
- [ ] Spacing on the 4px base; section gaps consistent.
- [ ] Content width comfortable on large screens.
- [ ] No competing focal points.
- [ ] Dense data has breathing room around it.

## 3. RTL / Arabic

- [ ] No physical `left/right` in new CSS.
- [ ] Directional icons flip correctly.
- [ ] Numbers/currency in LTR mono spans.
- [ ] Mixed Arabic/Latin text safe (`bdi`/`dir`).
- [ ] Arabic shaping and line-height correct.
- [ ] Tables: identifier at start, numerics at end.

## 4. States

- [ ] Loading (skeleton where appropriate).
- [ ] Empty (with CTA).
- [ ] No-results (with clear filters).
- [ ] Error (human message + retry).
- [ ] Permission denied handled.
- [ ] Offline handled where relevant.
- [ ] Disabled states readable.
- [ ] No fake placeholder data.

## 5. Interaction

- [ ] Hover, focus, active, disabled present.
- [ ] Focus ring visible.
- [ ] Motion 140–220ms; reduced-motion respected.
- [ ] Double-submit prevented.
- [ ] Destructive actions confirmed + permission-checked.
- [ ] Toasts for async success/failure.

## 6. Accessibility

- [ ] Native semantics used where possible.
- [ ] All controls labeled.
- [ ] Icon-only buttons have `aria-label` (Arabic).
- [ ] Modals: focus trap + restore + Escape + `aria-modal`.
- [ ] Tabs/menus: arrow keys + ARIA.
- [ ] Contrast ≥ 4.5:1 text.
- [ ] Keyboard-only task completion verified.
- [ ] Errors linked via `aria-describedby` + `aria-invalid`.

## 7. Responsive

- [ ] No horizontal overflow at 390px.
- [ ] Tables degrade to cards on mobile.
- [ ] Critical actions reachable on mobile.
- [ ] Touch targets ≥ 44px.
- [ ] Charts readable at all widths.
- [ ] Modals fit the viewport.

## 8. Data integrity

- [ ] Only real API data; no mocks.
- [ ] Money/date/qty via `lib/format.ts` or `Money`/`Qty`/`DateText`.
- [ ] Totals come from the API, not client recomputation.
- [ ] Currency and period shown.
- [ ] API contracts unchanged.
- [ ] Permissions unchanged.

## 9. Technical

- [ ] `tsc --noEmit` passes.
- [ ] `next build` passes.
- [ ] No new unnecessary dependency.
- [ ] No secrets or debug logs.
- [ ] No build artifacts committed.
- [ ] Relevant technical docs updated; project status changed only after verification.

---

## Verdict

| Result | Meaning |
|---|---|
| ✅ Pass | Merge allowed |
| 🟡 Pass with nits | Merge; fix nits in follow-up |
| ⛔ Block | Must fix before merge |

Reviewer: ____________  Date: ____________  Branch: ____________
