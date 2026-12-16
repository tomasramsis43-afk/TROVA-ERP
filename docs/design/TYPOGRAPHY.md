# Typography System

---

## 1. Families

| Role | Family | Source |
|---|---|---|
| UI / Arabic, headings | **Almarai** (Trova Design System) | self-hosted `public/fonts/almarai/` (`app/almarai.css`) |
| UI / English (`lang="en"`) | System UI (SF Pro, Segoe UI) | the platform |
| Numerals / codes | **IBM Plex Mono** | self-hosted |
| Mono fallback | **JetBrains Mono** | self-hosted |

CSS tokens:
```css
--font-ar: 'Almarai', -apple-system, BlinkMacSystemFont, 'Segoe UI', Tahoma, sans-serif;
--font-en: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', 'Almarai', sans-serif;
--font-display: var(--font-ar); /* var(--font-en) when <html lang="en"> */
--font-mono: 'IBM Plex Mono', 'JetBrains Mono', monospace;
```

Why Almarai: it is the Trova Design System typeface shared with Trova Hospital, so every Trova product reads the same; clean Arabic shapes at small sizes.

---

## 2. Type scale

| Role | Size | Weight | Line-height | Color |
|---|---|---|---|---|
| Page title | 24–30px | 800 | 1.25 | `--text` |
| Section title | 17–20px | 700 | 1.35 | `--text` |
| Card title | 15–17px | 700 | 1.4 | `--text` |
| Body | 14–15px | 500 | 1.6 | `--text` |
| Label | 12–13px | 600 | 1.4 | `--sub` |
| Hint / caption | 11.5–12px | 500 | 1.5 | `--sub` |
| KPI value | 26–32px | 800 | 1.1 | `--text` (mono) |
| Table cell | 13px | 500 | 1.4 | `--text` |
| Mono / code | 12.5–13px | 500 | 1.5 | `--text` |

Base body size in the app is **14px** (tables 13px, hints and badges at least 11.5px) to keep dense screens readable.

Almarai ships four weights: 300, 400, 700 and 800. Weights 500 and 600 in the CSS render as 400 and 700. The files in `public/fonts/almarai/` must be real WOFF2 (they start with the bytes `wOF2`) and stay outside the login redirect in `middleware.ts`; otherwise the browser silently falls back to a system font. The older Cairo files in `public/fonts/ftc2/` are no longer used by the UI.

---

## 3. Arabic specifics

- Increase line-height vs Latin: **1.55–1.7** for paragraphs.
- Never apply `letter-spacing` to Arabic — it breaks joining.
- Never uppercase Arabic.
- Avoid faux-bold; load real 600/700/800 weights.
- Use `font-feature-settings` only for Latin numerals if needed.
- Ensure diacritics have vertical room (no `overflow: hidden` on tight line boxes).

---

## 4. Numbers & currency

- Always `dir="ltr"` inside RTL context.
- Mono family, `font-variant-numeric: tabular-nums`.
- End-aligned in tables.
- Currency: use `lib/format.ts`; show `ج.م` or ISO consistently.
- Negative: leading minus, never trailing.
- Percent: `12.5%` with Latin digits, mono.

```tsx
<span className="mono" dir="ltr">1,250,000.00</span>
```

---

## 5. Mixed text

- Wrap Latin identifiers inside Arabic sentences in `<bdi>`.
- For a fully Latin value (IBAN, SKU), set `dir="ltr"` on the element.
- Avoid mixing digit systems in one table.

---

## 6. Hierarchy rules

1. Exactly one H1 per page (page title).
2. Card titles are not headings in the document outline unless semantically appropriate (`h2`/`h3`).
3. Secondary text must remain readable (use `--sub`, not lighter).
4. Weight carries hierarchy more than size at small scales.
5. Never center body copy.

---

## 7. Prohibited practices

- More than 3 weights in one view.
- Font sizes below 11px.
- Line-height < 1.4 for Arabic body.
- Letter-spacing on Arabic.
- Decorative display fonts.
- Numbers in the Arabic text font inside financial tables.

---

## 8. Checklist

- [ ] Scale respected.
- [ ] Arabic shaping correct.
- [ ] Numerals mono + LTR.
- [ ] Contrast AA.
- [ ] Weights consistent.
- [ ] Line-height comfortable for Arabic.
