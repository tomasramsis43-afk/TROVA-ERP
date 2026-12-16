# Visual Identity and UI Style Guide

> The product name is **TROVA ERP** (selected by the owner on 2026-12-14). On 2026-12-16 the owner approved the shared **Trova Design System**: every Trova product except Trova IPTV uses the Trova Hospital look and the Trova "four petals" logo.

## 1. Visual direction

The interface should communicate precision, calm, and confidence. It is a business and financial application: numbers must be clear, decisions traceable, and workflows predictable.

Three design qualities: **Precision · Calm · Clarity.**

## 2. Interface personality

| Trait | Expression |
|---|---|
| Precise | aligned columns, tabular numerals, clear grids |
| Calm | generous whitespace, restrained accents, soft depth |
| Confident | strong navigation hierarchy, decisive primary actions |
| Modern | flat solid fills, hairline borders, consistent rounded corners, restrained surfaces |
| Arabic-first | Almarai typography, correct RTL behavior throughout |

Avoid playful, neon, decorative, cluttered, or generic admin-template styling.

## 3. Existing visual system

The interface follows the Trova Design System, taken from Trova Hospital: one blue accent, frosted glass surfaces over a calm blue wallpaper, a light sidebar drawer and a floating bottom dock with a solid blue active item, hairline borders, and soft depth.

- Primary / accent: `#0A63D1` (dark theme text accent `#4DA3FF`); there is no second accent color
- Light sidebar surface with a solid blue active item
- Almarai typography for Arabic and headings (self-hosted in `public/fonts/almarai`), the system UI font for English, and Arabic RTL support
- Glass panels: radius 18px, `--glass-blur` (32px, saturate 180%), `--glass-shadow`; controls 36px tall with radius 8px
- The Trova four-petals mark (`components/TrovaMark.tsx`) in the sidebar header, login screen, favicon and PWA icons
- Full light and dark theme support

The CSS tokens in `apps/web/app/globals.css` are the implementation source of truth. Do not duplicate token values in page-level styles.

The product name is TROVA ERP; write it exactly so. The logo is the shared Trova four-petals mark; do not alter it or invent another mark. Any further identity decision must be explicitly confirmed by the repository owner before implementation.

## 4. Voice and tone (UI copy)

- Arabic first, concise, professional, and clear.
- Actions use verbs: «حفظ»، «ترحيل»، «إلغاء».
- States are informative: «جارٍ التحميل…»، «لا توجد فواتير بعد»، «تم الحفظ».
- Errors explain what happened and what the user can do next.
- Never blame the user or expose stack traces.

## 5. Visual pillars

1. **Clear structure** — navigation anchors the workspace.
2. **Blue means action** — primary, focus, and active states only.
3. **Numbers are essential data** — tabular, aligned, and never decorative.
4. **Soft depth** — shadows suggest layers without visual noise.
5. **Consistency** — shared patterns create recognition.

## 6. Themes

| Theme | Use |
|---|---|
| Light (default) | office / daylight |
| Dark | night shifts, low-light, preference |
| System | follows OS |

No third theme ships by default. Alternative palettes remain proposals until explicitly approved.

## 7. Imagery and iconography

- Icons use a consistent 1.7–2px stroke, rounded caps, and a 24px grid.
- Do not mix unrelated icon families.
- Avoid stock photography inside the application; login art should remain abstract unless product requirements say otherwise.

## 8. Motion

- Typical duration: 140–220ms, ease-out.
- Motion is purposeful: feedback, continuity, or attention.
- Respect `prefers-reduced-motion`.

## 9. What high quality means

- precise alignment,
- consistent spacing,
- restrained color,
- clear typography,
- unambiguous financial data,
- fast and predictable interactions.

## 10. Review checklist

- [ ] Navigation is clear and calm.
- [ ] Primary action is unmistakable.
- [ ] Numbers are aligned and tabular.
- [ ] Arabic typography and RTL are correct.
- [ ] Accent colors are restrained.
- [ ] Light and dark themes are both intentional.
- [ ] The product name appears only as «TROVA ERP»; no unapproved wordmark has been introduced.
