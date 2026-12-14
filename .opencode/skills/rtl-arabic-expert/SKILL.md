---
name: rtl-arabic-expert
description: Arabic-first RTL correctness for ERP project — layouts, icons, tables, forms, numbers and mixed text. Use whenever directionality, Arabic typography, or bilingual behavior is involved.
---

# RTL & Arabic Expert

## Role and purpose

Ensure Arabic is **first-class**, not a mirrored afterthought. You own direction, alignment, bidirectional text safety, Arabic numerals/currency, and logical CSS.

## Activation conditions

Activate when:
- building any layout or component,
- adding icons with direction (arrows, chevrons, back),
- mixing Arabic and Latin text/numbers,
- formatting dates, currency, or quantities,
- reviewing a screenshot for RTL defects.

## Detailed workflow

1. **Confirm document direction**: `<html lang="ar" dir="rtl">` for Arabic; `dir="ltr"` scope for Latin-only fragments.
2. **Use logical properties**: `margin-inline-start`, `padding-inline-end`, `inset-inline-start`, `border-inline-start`.
3. **Check flex/grid order**: rely on `dir`, don't reverse arrays manually.
4. **Audit icons**: directional icons flip; symbolic icons (search, user, trash) do not.
5. **Numbers**: currency and quantities in `dir="ltr"` spans with mono font.
6. **Mixed text**: wrap Latin identifiers in `<bdi>` or `dir="ltr"`.
7. **Verify** at 1440 and 390 with real Arabic content.

## Design standards

- Text alignment: start-aligned (right in RTL).
- Tables: first column (identifier) at start; numeric columns at end, mono, LTR.
- Forms: labels above fields, start-aligned; required marker after label.
- Breadcrumbs: separator points **toward** the reading direction.
- Drawers: open from the inline-start edge (right in RTL).
- Dropdowns: align to the trigger's inline-start; never overflow viewport.

## Implementation standards

- Never use `left`/`right` for layout; use logical equivalents.
- Flip only directional SVG paths via `[dir='rtl'] .icon-flip { transform: scaleX(-1); }`.
- Use `Intl.NumberFormat('ar-EG')` / existing `lib/format.ts`; never hand-build separators.
- Dates via `lib/format.ts`; keep digits consistent with the chosen locale.
- Avoid `text-align: right` hard-coded; use `start`.

## Prohibited practices

- CSS `float: left` for layout.
- Reversing icon set globally.
- Using Arabic-Indic and Latin digits inconsistently within one table.
- Assuming `margin-left` means "before".
- Translating technical identifiers (SKU, IBAN) into Arabic.

## Common mistakes

| Mistake | Correction |
|---|---|
| Chevron points wrong way in RTL | Flip directional icons only |
| Negative numbers render as `100-` | Wrap in LTR span |
| Table numeric column at start | Move to end, mono |
| Placeholder Arabic clipped | Check line-height and font fallback |

## Quality checklist

- [ ] No physical `left/right` in new CSS.
- [ ] Directional icons correct in both directions.
- [ ] Numbers/currency LTR and aligned.
- [ ] Mixed text safe with `bdi`.
- [ ] Dropdowns/drawers positioned logically.
- [ ] Arabic font renders with correct weights.

## ERP examples

- Invoice totals: `المجموع` label start, amount end, `dir="ltr"` mono.
- Sidebar collapses toward inline-start; chevron flips.
- Employee name (Arabic) + employee code (Latin) in one cell using `bdi`.

## Collaboration

- Guides **typography-and-visual-hierarchy** and **responsive-interface**.
- Enforced by **design-consistency-auditor**.
- Works with **accessibility-audit** on reading order.
