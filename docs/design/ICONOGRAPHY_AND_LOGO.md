# Iconography and Application Mark Guidance

This document describes icon consistency and neutral application-mark usage. It does not assign a product name, wordmark, or final brand identity.

## 1. Icon system

- Source: `apps/web/components/Icon.tsx` — inline SVG registry, `<Icon name="…" size={18} />`.
- Grid: 24×24, stroke 1.7–2, rounded caps/joins, `currentColor`.
- Style: **outline only** (consistent with the existing set). No filled icons mixed in, except tiny status dots.
- Sizes: 16 (inline), 18 (default UI), 20 (nav), 24 (feature), 32 (empty state).
- Color inherits text color; active nav icons are white; muted icons use `--sub`.

### Adding an icon

1. Add a path entry to the registry in `Icon.tsx`.
2. Keep the 24px viewBox and stroke rules.
3. Name semantically (`invoice`, `stock`, `wallet`), not visually.
4. Verify RTL: mark directional icons (arrows, chevrons) as flippable.

### Directional icons

| Flip in RTL | Do not flip |
|---|---|
| arrow-left/right | search |
| chevron-left/right | user |
| back/forward | trash |
| indent/outdent | settings |

Implement with a `.icon-flip` class under `[dir='rtl']`.

## 2. Icon usage rules

- One icon per action label; don't stack icons.
- Icon-only buttons must have an accessible Arabic `aria-label`.
- Don't use an icon to replace a clear label for destructive actions.
- Keep optical size consistent within a row.
- No emoji as UI icons.

## 3. Application mark

- Keep any existing app mark visually simple and legible at small sizes.
- Use the existing semantic color tokens; do not hard-code a separate palette.
- Do not add a product wordmark, product name, or Arabic business-name lockup until the repository owner explicitly confirms the identity.
- Compact app surfaces may use an approved symbol only; do not invent a new symbol during unrelated maintenance.

## 4. Placement

- Sidebar: inline-start, with organization/branch context below.
- Login: keep identity treatment restrained and consistent with the approved app assets.
- Print documents: small approved mark plus document title; never dominate.
- Never place a mark over a photo without sufficient contrast.

## 5. Misuse

- Stretching or skewing.
- Recoloring outside approved theme tokens.
- Adding unapproved shadows or outlines.
- Rotating the mark.
- Placing on low-contrast backgrounds.
- Introducing a new wordmark or product name without owner approval.

## 6. App icons and PWA

- Keep manifest theme/background colors aligned with the application tokens.
- Maskable icons must keep the symbol within the safe zone (80%).
- Dark-mode assets must remain legible on dark surfaces.

## 7. Checklist

- [ ] Consistent outline icon style.
- [ ] Correct size per context.
- [ ] Directional icons flip in RTL.
- [ ] Icon-only buttons have accessible labels.
- [ ] App mark is legible at required sizes.
- [ ] No unapproved name or wordmark has been introduced.
