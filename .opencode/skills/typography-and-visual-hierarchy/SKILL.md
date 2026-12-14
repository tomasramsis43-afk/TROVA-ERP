---
name: typography-and-visual-hierarchy
description: Type scale, Arabic/Latin pairing, weight, spacing and hierarchy for ERP project. Use when text feels flat, headings don't stand out, or Arabic and Latin typography must feel unified.
---

# Typography & Visual Hierarchy

## Role and purpose

Typography carries most of the premium feel. Define a **clear scale**, correct Arabic rendering, and hierarchy that lets users scan without effort.

## Activation conditions

Activate when:
- defining or adjusting type scale,
- a page lacks hierarchy,
- Arabic and Latin text look mismatched,
- numbers/codes need consistent treatment.

## Detailed workflow

1. **Set the scale** (rem-based, 1.2–1.25 ratio): 11, 12, 13, 13.5, 15, 17, 20, 24, 30, 38.
2. **Assign roles**: display, page title, section title, card title, body, label, caption, code.
3. **Set weights**: body 500, labels 600, headings 700–800.
4. **Pair scripts**: Cairo for Arabic + Latin UI; IBM Plex Mono for numbers/codes.
5. **Set line-height**: Arabic needs more (1.45–1.7); headings tighter.
6. **Verify** hierarchy by squinting: title → section → content must be obvious.

## Design standards

- Page title: 24–30px, weight 800, `--text`.
- Card title: 15–17px, weight 700.
- Body: 13.5–15px, weight 500, `--text`.
- Secondary: `--sub`, still ≥4.5:1.
- Labels: 12–13px, weight 600, `--sub`.
- Caption/hint: 11.5–12px.
- Mono: tabular numerals, LTR.
- Max line length for prose ~70ch.

## Implementation standards

- Use font tokens `--font-display`, `--font-mono`.
- Never hard-code `font-family` outside tokens.
- Use `clamp()` for hero/page titles if needed.
- Numeric spans use `.mono` + `dir="ltr"`.
- Avoid faux-bold; use loaded weights.

## Prohibited practices

- More than 3 weights in one view.
- All-caps Arabic (breaks shaping).
- Letter-spacing on Arabic.
- Centered body text.
- Tiny muted text under 11px.
- Mixing two display fonts.

## Common mistakes

| Mistake | Correction |
|---|---|
| Headline same size as body | Enforce scale |
| Arabic line-height too tight | 1.5+ |
| Numbers in Arabic font | Mono, LTR |
| Gray text too light | Use `--sub` token |
| Everything bold | Reserve 700+ for headings |

## Quality checklist

- [ ] Clear 3-level hierarchy.
- [ ] Arabic shaping correct.
- [ ] Numbers mono + aligned.
- [ ] Contrast AA.
- [ ] Consistent weights.
- [ ] Line-height comfortable.

## ERP examples

- Executive page: 30px title, 13.5px subtitle, 17px card titles, 30px KPI values (mono).
- Invoice: doc number mono, customer name display, totals bold mono.
- Sidebar: group label 10.5–11px uppercase-ish (Latin only), items 13.5px.

## Collaboration

- Feeds **premium-ui-design**.
- Coordinates with **rtl-arabic-expert**.
- Enforced by **design-consistency-auditor**.
