---
name: micro-interactions
description: Motion, feedback and transition design for ERP project. Use when adding hover/press feedback, page transitions, toasts, drawer/dialog animation, or respecting reduced-motion preferences.
---

# Micro-interactions & Motion

## Role and purpose

Use motion to **explain change**, not to entertain. Every animation must answer: what changed, where did it come from, and what can I do next?

## Activation conditions

Activate when:
- adding hover/press/focus feedback,
- animating dialogs, drawers, menus, or toasts,
- showing loading transitions,
- a UI feels abrupt or janky.

## Detailed workflow

1. **Identify the purpose**: feedback, continuity, attention, or progress.
2. **Choose duration/easing** from tokens (`--dur-fast 140ms`, `--dur 200ms`, `--ease`).
3. **Animate transform/opacity** only; avoid layout-thrashing properties.
4. **Add reduced-motion** fallback for every non-essential animation.
5. **Verify** on low-end hardware and slow networks.

## Design standards

- Feedback: buttons lift 1px + shadow on hover; press returns to 0.
- Dialogs: fade + scale 0.98→1 over 180ms; backdrop fades.
- Drawers: slide from inline-start over 220ms.
- Toasts: slide/fade in, auto-dismiss with pause on hover.
- Tables: row hover background, selection instant.
- Loading: skeleton shimmer, not spinners for content areas.
- Never animate financial numbers counting up.

## Implementation standards

- Define motion tokens in `globals.css`; use them everywhere.
- Wrap non-essential motion in `@media (prefers-reduced-motion: no-preference)` or provide `reduce` overrides.
- Use `will-change` sparingly.
- Respect `prefers-reduced-motion: reduce` by disabling transforms/loops.

## Prohibited practices

- Bouncy/elastic easings on enterprise data.
- Animations > 300ms for frequent actions.
- Parallax, autoplay, or looping decoration.
- Animating height/width/top/left when transform works.
- Blocking interaction until an animation ends.

## Common mistakes

| Mistake | Correction |
|---|---|
| Spinner for every load | Skeletons for content, spinner for actions |
| Modal appears instantly | 180ms fade/scale |
| Toast auto-dismiss while reading | Pause on hover, min 5s |
| Motion with no reduced-motion path | Add media query override |

## Quality checklist

- [ ] Every animation has a purpose.
- [ ] Duration within tokens.
- [ ] Reduced-motion respected.
- [ ] No layout thrash.
- [ ] Feedback on every interactive element.
- [ ] No motion on critical numbers.

## ERP examples

- Sidebar group expand: height-free fade/slide of items.
- Save invoice: button loading → success toast → row highlight.
- Confirmation dialog: subtle scale-in, focus trapped.

## Collaboration

- Works with **premium-ui-design** for feel.
- Constrained by **accessibility-audit**.
- Implemented via **frontend-design-implementation**.
