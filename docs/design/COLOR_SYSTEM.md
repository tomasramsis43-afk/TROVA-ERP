# Application Color System

> Canonical values live in `apps/web/app/globals.css`. This document explains intent.

---

## 1. Core palette

The palette is a single blue accent on neutral surfaces, with status colors. It follows the visual system of the owner's hospital application (colors, sidebar and screen look). The hospital application's wallpaper and glass backgrounds are **not** part of this palette; the page and login backgrounds keep their own styling.

### Light

| Token | Value | Role |
|---|---|---|
| `--primary` | `#0a63d1` | Action, focus, active |
| `--primary-2` | `#084fa8` | Hover / pressed |
| `--primary-soft` | `#e6f0fd` | Tinted fills |
| `--primary-fill` | `#0a63d1` | Solid fill that carries white text (same in both themes) |
| `--primary-fill-hover` | `#084fa8` | Hover for `--primary-fill` |
| `--accent` | `#0a63d1` | Same blue; there is no second accent color |
| `--bg` | `#f5f5f7` | App canvas |
| `--bg-soft` | `#f5f5f7` | Secondary canvas |
| `--card` | `#ffffff` | Surfaces |
| `--text` | `#1d1d1f` | Primary text |
| `--text-2` | `#3a3a3c` | Secondary text |
| `--sub` | `#55555a` | Muted text |
| `--line` | `#e5e5ea` | Borders/dividers |
| `--ok` | `#1b6b34` | Success/positive |
| `--warn` | `#8a4b00` | Warning |
| `--danger` | `#a4161a` | Error/destructive |
| `--side` | `#ffffff` | Sidebar surface (light) |

### Dark

| Token | Value | Role |
|---|---|---|
| `--primary` | `#4da3ff` | Action (raised for contrast) |
| `--primary-2` | `#0a63d1` | Hover |
| `--primary-fill` | `#0a63d1` | Solid fill with white text |
| `--bg` | `#1e1e20` | Canvas |
| `--bg-soft` | `#232326` | Secondary |
| `--card` | `#2a2a2d` | Surfaces |
| `--text` | `#f5f5f7` | Text |
| `--sub` | `#b4b4ba` | Secondary |
| `--line` | `#3a3a3e` | Borders |
| `--ok` | `#5fd07f` | Success |
| `--warn` | `#ffb454` | Warning |
| `--danger` | `#ff7a73` | Danger |
| `--side` | `#2a2a2d` | Sidebar surface |

---

## 2. Solid fills (no gradients)

`--grad` and `--grad-hover` keep their names so existing components keep working, but their values are now solid colors (`--primary-fill` and `--primary-fill-hover`). Use them for the primary button and the active navigation item. Do not introduce new gradients on controls, cards, or data marks.

---

## 3. Semantic mapping

| Meaning | Token | Badge tone |
|---|---|---|
| Posted / paid / active | `--ok` | `ok` |
| Draft / pending / warning | `--warn` | `warn` |
| Reversed / failed / overdue | `--danger` | `danger` |
| Informational | `--primary` | `info` |
| Neutral / archived | `--sub` | `muted` |

Never use color alone: always pair with text or icon.

---

## 4. Surface elevation

| Level | Light | Dark |
|---|---|---|
| Canvas | `--bg` | `--bg` |
| Card | `--card` + `--line` + `--shadow-sm` | `--card` + `--line` |
| Popover | `--card` + `--shadow` | `--card` + `--shadow` |
| Modal | `--card` + `--shadow-lg` | `--card` + `--shadow-lg` |

Dark mode elevation is expressed by **lighter surfaces and borders**, not heavier shadows.

---

## 5. Chart palette

Ordered for categorical series (max 6):

1. `--primary`
2. `--ok`
3. `--warn`
4. `--danger`
5. `#4aa8ff` (info blue)
6. `--sub`

Rules: emphasize the primary series; others at reduced saturation; never rainbow.

---

## 6. Contrast rules

- Body text on card: `--text` on `--card` → AA+.
- Muted text: `--sub` on `--card` → verify ≥4.5:1; do not go lighter.
- Primary button: white on `--primary-fill` (`#0a63d1`) → AA.
- Danger text on light: use `--danger` at 600 weight, not thin.
- Focus ring: 3px `--ring` around any control.

---

## 7. Prohibited color use

- Raw hex in components.
- Two different colors for the same status.
- Color-only meaning.
- Pure black `#000` text or pure white backgrounds in dark mode.
- Neon/saturated tints as large fills.
- Gradients on controls, cards, or data marks.

---

## 8. Accessibility notes

- Dark mode raises primary lightness (`#4da3ff`) for contrast on `#1e1e20`.
- Dark surfaces are never pure black to reduce halation.
- Disabled states keep text legible (opacity ≥ 0.55).
