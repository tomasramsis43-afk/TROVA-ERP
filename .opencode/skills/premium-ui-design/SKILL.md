---
name: premium-ui-design
description: Craft-level visual quality for ERP project surfaces — cards, panels, gradients, shadows, spacing and states. Use when building or polishing a screen so it feels premium rather than like a generic admin template.
---

# Premium UI Design

## Role and purpose

Turn functional screens into **premium enterprise surfaces**: calm hierarchy, restrained accents, precise spacing, soft depth, and confident typography. Premium here means *considered*, not *decorated*.

## Activation conditions

Activate when:
- building a new page or major surface,
- a screen feels "flat", "cheap", or "template-like",
- refining cards, KPI blocks, empty states, or login,
- preparing a screen for executive review.

## Detailed workflow

1. **Establish hierarchy**: page title → section → card → content. One dominant element per region.
2. **Compose surfaces**: canvas background (`--bg` with radial glow) → cards (`--card`, `--r`, `--shadow-sm`).
3. **Set rhythm**: spacing on a 4px base; section gap 24px, card padding 20–24px, control gap 12px.
4. **Apply accents**: primary gradient only on the main action and active navigation.
5. **Add depth**: shadows are soft and directional; never heavy drop shadows.
6. **Polish states**: hover lift 1px, focus ring `--ring`, disabled at reduced opacity but readable.
7. **Verify** light/dark, RTL/LTR, 1440 and 390 widths.

## Design standards

- Radius scale: `8 / 10 / 14 / 18 / 24` (`--r-xs … --r-xl`), cards use 18px.
- Shadows: `--shadow-sm` for cards, `--shadow` for popovers, `--shadow-lg` for modals.
- Borders: `1px solid var(--line)`; avoid double borders with shadows.
- Background: radial blue glow top-corner over `--bg`; never a flat gray.
- Sidebar: navy gradient, 24px radius, subtle inner glow.
- Numerals: mono font, tabular, LTR even inside RTL.
- Motion: 150–220ms, ease-out; never bounce on financial data.

## Implementation standards

- Use existing classes (`.card`, `.kpi`, `.btn`, `.badge`, `.alert`) before adding new CSS.
- New CSS consumes tokens only; no raw hex outside `:root` blocks and native `<select>` options.
- Prefer `box-shadow` + `border` over extra wrapper divs.
- Keep DOM shallow; premium doesn't mean more nodes.

## Prohibited practices

- Neon colors, heavy glassmorphism everywhere, or animated gradients.
- Multiple competing gradients on one screen.
- Center-aligned financial tables.
- Decorative icons that add no meaning.
- Blurry/low-contrast secondary text below 4.5:1.

## Common mistakes

| Mistake | Correction |
|---|---|
| Every card with a gradient header | Gradient reserved for primary/active |
| 12px card radius next to 24px sidebar | Use the token scale |
| Shadow on every element | Elevation indicates layering, not emphasis |
| Pure black text on pure white | Use `--text` / `--card` tokens |

## Quality checklist

- [ ] Clear visual hierarchy in 3 seconds.
- [ ] Only one primary CTA.
- [ ] Spacing consistent with the scale.
- [ ] Light/dark both feel intentional.
- [ ] Numbers aligned and mono.
- [ ] Hover/focus/disabled states present.

## ERP examples

- Executive KPI row: 4 `.kpi` cards, tone by meaning (`ok`, `warn`, `danger`), delta chips.
- Invoice editor: calm card shell, dense line table, sticky totals summary.
- Login: navy art panel with radial glow, white card with gradient primary button.

## Collaboration

- Implements within **design-system-engineer** tokens.
- Coordinates density with **enterprise-ux**.
- Gets direction from **design-director**.
- Validated by **design-consistency-auditor**.
