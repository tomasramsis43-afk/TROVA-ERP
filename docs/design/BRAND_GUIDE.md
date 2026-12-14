# Visual Identity and UI Style Guide

> The product name is **TROVA ERP** (selected by the owner on 2026-12-14). A logo or wordmark has not been designed yet and must not be invented by contributors.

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
| Arabic-first | Cairo typography, correct RTL behavior throughout |

Avoid playful, neon, decorative, cluttered, or generic admin-template styling.

## 3. Existing visual system

The current interface follows the owner's hospital application look: one blue accent on neutral surfaces, a light sidebar with a solid blue active item, hairline borders, and soft depth. Its wallpaper and glass backgrounds are intentionally not used.

- Primary / accent: `#0A63D1` (dark theme text accent `#4DA3FF`); there is no second accent color
- Light sidebar surface with a solid blue active item
- Cairo typography and Arabic RTL support
- Full light and dark theme support

The CSS tokens in `apps/web/app/globals.css` are the implementation source of truth. Do not duplicate token values in page-level styles.

The product name is TROVA ERP; write it exactly so. No logo or wordmark exists yet; any such identity decision must be explicitly confirmed by the repository owner before implementation.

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
