---
name: responsive-interface
description: Breakpoint strategy and adaptive layouts for ERP project across desktop, laptop, tablet and mobile. Use when building layouts, tables, navigation or forms that must work on any screen.
---

# Responsive Interface

## Role and purpose

Guarantee the ERP is usable from a 1920px control room to a 390px field phone, without horizontal overflow or hidden critical actions.

## Activation conditions

Activate when:
- building a page layout or grid,
- a table needs a mobile strategy,
- navigation needs to adapt,
- testing breakpoints or fixing overflow.

## Detailed workflow

1. **Set breakpoints**: `1920`, `1440`, `1280`, `1024`, `768`, `390`.
2. **Choose layout per breakpoint**: multi-column → single column; persistent nav → drawer.
3. **Table strategy**:
   - ≥1024: full table, sticky header, horizontal scroll only if needed.
   - 768–1023: hide low-priority columns.
   - <768: card list (label/value stacked) — never a squeezed table.
4. **Form strategy**: 12-col grid → 2 → 1 column; sticky submit bar on mobile.
5. **Touch targets**: ≥44×44px on touch.
6. **Test** with real content in Arabic.

## Design standards

- Content max-width on large screens (~1440–1600) with comfortable gutters.
- Sidebar: fixed 268px on desktop, icon-rail or drawer on smaller.
- Topbar condenses: search becomes icon, labels hide, actions collapse into menu.
- No horizontal page scroll at any width.
- Charts stack vertically below 768.
- KPI grid: 4 → 2 → 1.

## Implementation standards

- Mobile-first or desktop-first consistently; the repo is desktop-first — keep it consistent.
- Use CSS grid/flex with `minmax()` and `clamp()`.
- Prefer container-aware widths (`100%`, `max-width`) over fixed px.
- Hide secondary columns with a class, but always provide a card view for critical data.
- Test via the in-app browser at each breakpoint and screenshot.

## Prohibited practices

- `overflow-x: hidden` to mask a broken layout.
- Hiding primary actions on mobile.
- Fixed-width modals that exceed viewport.
- Tiny tap targets.
- Assuming mobile users only "view".

## Common mistakes

| Mistake | Correction |
|---|---|
| Table shrinks to unreadable | Switch to card list |
| Modal wider than phone | `max-width: 100%`, full-screen on mobile |
| Sidebar overlaps content | Content margin uses the same token |
| Font too small on phone | Base ≥13.5px, inputs 16px to avoid zoom |

## Quality checklist

- [ ] No horizontal overflow at 390px.
- [ ] Critical actions reachable on mobile.
- [ ] Tables degrade to cards.
- [ ] Touch targets ≥44px.
- [ ] Charts readable at every width.
- [ ] Screenshots captured per breakpoint.

## ERP examples

- Sales list: table on desktop, cards on mobile with customer/amount/status.
- Invoice editor: two-column on desktop, single column with sticky totals on mobile.
- Sidebar: expanded → collapsed rail → drawer.

## Collaboration

- Pairs with **mobile-operations-ux**.
- Uses **rtl-arabic-expert** for logical layout.
- Verified in **usability-testing-and-quality-review**.
