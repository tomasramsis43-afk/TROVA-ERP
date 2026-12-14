> **Archived.** This FTC2 theme was replaced in December 2026 by the current TROVA ERP look (see `docs/design/BRAND_GUIDE.md`). Its preview images were removed.

# ثيم FTC2 المطبَّق على ERP

تم تطبيق الهوية البصرية المستخرجة من برنامج **FTC2** (هوية "نبض") على واجهة النظام:
نفس الألوان، الخطوط، أنصاف الأقطار، الظلال، والشكل العام — مع دعم الوضع الفاتح والداكن.

| المعاينة | الملف |
|---|---|
| الوضع الفاتح | `docs/theme/preview-light.png` |
| الوضع الداكن | `docs/theme/preview-dark.png` |

---

## ما الذي تغيّر؟

| الملف | التغيير |
|---|---|
| `apps/web/app/globals.css` | إعادة بناء كاملة للثيم: المتغيّرات، الشريط الجانبي الكحلي، الهيدر الزجاجي، الأزرار المتدرّجة، البطاقات، الجداول، الحقول، النوافذ، التنبيهات، شاشة الدخول… |
| `apps/web/app/fonts.css` | تعريفات `@font-face` لخطوط **Cairo / IBM Plex Sans Arabic / IBM Plex Mono / JetBrains Mono** محليًا (تعمل بدون إنترنت). |
| `apps/web/public/fonts/ftc2/` | ملفات الخطوط `woff2`. |
| `apps/web/app/layout.tsx` | استيراد `fonts.css` + تحديث `themeColor` إلى `#2f6bff`. |
| `apps/web/app/login/page.tsx` | تحديث ألوان النصوص الثابتة في شاشة الدخول لتطابق الكحلي/الأزرق. |
| `apps/web/components/PwaRegister.tsx` | ألوان شريط حالة الاتصال. |
| `apps/web/public/manifest.json` | `theme_color: #2f6bff` و`background_color: #f5f7fd`. |
| `apps/web/public/offline.html` + `desktop/offline.html` | صفحة "غير متصل" بنفس الهوية. |
| `apps/mobile/src/screens/theme.ts` | نفس لوحة الألوان لتطبيق الموبايل (React Native). |

> تطبيق الديسكتوب (`desktop/main.js`) يحمّل واجهة الويب نفسها، لذلك أخذ الثيم تلقائيًا.

---

## لوحة الألوان

| المتغيّر | فاتح | داكن | الاستخدام |
|---|---|---|---|
| `--primary` | `#2f6bff` | `#6b95ff` | الأزرق الأساسي |
| `--primary-2` | `#1f4fd8` | `#3d74ff` | Hover / غامق |
| `--accent` | `#6d5efc` | `#9a8dff` | البنفسجي الثانوي |
| `--bg` | `#f5f7fd` | `#070d1d` | خلفية الصفحة |
| `--card` | `#ffffff` | `#101a33` | البطاقات |
| `--bg-soft` | `#f2f5fc` | `#0b1428` | خلفية ثانوية |
| `--text` | `#0d1b3e` | `#eaf0ff` | النص الأساسي |
| `--sub` | `#5c6b8a` | `#9aabc9` | النص الثانوي |
| `--line` | `#e6eaf4` | `#22304f` | الحدود |
| `--ok` | `#0f9d63` | `#3ddc97` | نجاح |
| `--warn` | `#d98300` | `#ffc266` | تحذير |
| `--danger` | `#e0454a` | `#ff7b81` | خطر |
| `--side` | `#0b1736` | `#0a1430` | الشريط الجانبي |

- **التدرّج المميز:** `linear-gradient(135deg, #2f6bff 0%, #5a4be0 100%)` للأزرار وعنصر القائمة النشط.
- **الشريط الجانبي:** `linear-gradient(180deg, #0c1838, #0a142f 55%, #081126)` مع توهّج أزرق أعلى الشريط، نصف قطر `24px`.
- **الهيدر:** زجاجي شبه شفاف مع `backdrop-filter: blur(18px)` ونصف قطر `18px`.
- **الخط:** `Cairo` وزن `500` للنص و`800` للعناوين، والأرقام/الأكواد `IBM Plex Mono`.

---

## كيف يعمل الوضع الداكن؟

- المستخدم يختار من زر المظهر في الهيدر، فيُضاف `data-theme="dark"` إلى `<html>` (أو `light`).
- عند اختيار "system" يُحذف `data-theme` ويتبع تفضيل النظام عبر `prefers-color-scheme`.
- كل الألوان معرّفة كمغيّرات CSS، لذلك يكفي تعديل قيم `:root` لتغيير الهوية بالكامل.

---

## تخصيص سريع

غيّر المتغيّرات التالية في `apps/web/app/globals.css`:

```css
:root {
  --primary: #2f6bff;   /* اللون الأساسي */
  --accent:  #6d5efc;   /* اللون الثانوي */
  --bg:      #f5f7fd;   /* خلفية الصفحة */
  --r:       18px;      /* نصف قطر البطاقات */
}

:root[data-theme='dark'] {
  --primary: #6b95ff;
  --accent:  #9a8dff;
  --bg:      #070d1d;
}
```
