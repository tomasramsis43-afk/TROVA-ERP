# Application Color System

> Canonical values live in `apps/web/app/globals.css`. This document explains intent.

---

## 1. Core palette

### Light

| Token | Value | Role |
|---|---|---|
| `--primary` | `#2f6bff` | Action, focus, active |
| `--primary-2` | `#1f4fd8` | Hover / pressed |
| `--accent` | `#6d5efc` | Secondary accent, gradient end |
| `--accent-2` | `#5a4be0` | Accent deep |
| `--bg` | `#f5f7fd` | App canvas |
| `--bg-soft` | `#f2f5fc` | Secondary canvas |
| `--card` | `#ffffff` | Surfaces |
| `--text` | `#0d1b3e` | Primary text |
| `--sub` | `#5c6b8a` | Secondary text |
| `--line` | `#e6eaf4` | Borders/dividers |
| `--ok` | `#0f9d63` | Success/positive |
| `--warn` | `#d98300` | Warning |
| `--danger` | `#e0454a` | Error/destructive |
| `--side` | `#0b1736` | Sidebar base |

### Dark

| Token | Value | Role |
|---|---|---|
| `--primary` | `#6b95ff` | Action (raised for contrast) |
| `--primary-2` | `#3d74ff` | Hover |
| `--accent` | `#9a8dff` | Accent |
| `--bg` | `#070d1d` | Canvas |
| `--bg-soft` | `#0b1428` | Secondary |
| `--card` | `#101a33` | Surfaces |
| `--text` | `#eaf0ff` | Text |
| `--sub` | `#9aabc9` | Secondary |
| `--line` | `#22304f` | Borders |
| `--ok` | `#3ddc97` | Success |
| `--warn` | `#ffc266` | Warning |
| `--danger` | `#ff7b81` | Danger |
| `--side` | `#0a1430` | Sidebar |

---

## 2. Gradients

| Token | Value | Use |
|---|---|---|
| `--grad` | `linear-gradient(135deg,#2f6bff,#5a4be0)` | Primary button, active nav |
| `--grad-hover` | `linear-gradient(135deg,#3d74ff,#6d5efc)` | Hover |
| Sidebar | `radial-gradient(220px 150px at 72% 0%, rgba(107,149,255,.22), transparent), linear-gradient(180deg,#0c1838,#0a142f 55%,#081126)` | Frame |

Gradient is a **signal**, not a background. Use at most one gradient surface per view.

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
2. `--accent`
3. `--ok`
4. `--warn`
5. `#4aa8ff` (info blue)
6. `--sub`

Rules: emphasize the primary series; others at reduced saturation; never rainbow.

---

## 6. Contrast rules

- Body text on card: `--text` on `--card` → AA+.
- Muted text: `--sub` on `--card` → verify ≥4.5:1; do not go lighter.
- Primary button: white on `--grad` → AA for ≥14px bold.
- Danger text on light: use `--danger` at 600 weight, not thin.
- Focus ring: 3px `--ring` around any control.

---

## 7. Prohibited color use

- Raw hex in components.
- Two different colors for the same status.
- Color-only meaning.
- Pure black `#000` text or pure white backgrounds in dark mode.
- Neon/saturated tints as large fills.
- Gradients on data marks.

---

## 8. Accessibility notes

- Dark mode raises primary lightness (`#6b95ff`) for contrast on `#070d1d`.
- Dark surfaces are never pure black to reduce halation.
- Disabled states keep text legible (opacity ≥ 0.55).
