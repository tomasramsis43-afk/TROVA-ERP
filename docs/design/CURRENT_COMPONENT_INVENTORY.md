# Current Component Inventory

> Phase 0 deliverable. Describes **what exists today** (not aspirations), so the design system can extend rather than duplicate.
> Source of truth: `apps/web/components/*`, `apps/web/app/globals.css`.

---

## 1. How components are organized

| Layer | Location | Notes |
|---|---|---|
| Primitives | `components/ui.tsx` | 25 exports: buttons, forms, table, modal, cards, badges, alerts, pagination… |
| Shell | `components/AppShell.tsx` | Sidebar, topbar, quick search, quick-create, user menu |
| Icons | `components/Icon.tsx` | Inline SVG registry, `<Icon name size />` |
| Providers | `components/Providers.tsx` | Language, direction, theme, toasts, confirm dialogs |
| Feature pages | `components/ResourcePage.tsx`, `InvoicePage.tsx`, `OrdersPage.tsx`, `PartyPage.tsx`, `hr/` (HR pages, one file per route), `ProductPicker.tsx`, `VisitsTab.tsx`, `PrintTemplates.tsx` | Large, page-specific compositions |
| Tokens / CSS | `app/globals.css` | Single stylesheet, semantic classes + utilities |
| Fonts | `app/almarai.css`, `app/fonts.css` | Self-hosted Almarai (UI) and IBM Plex Mono (codes) |

**No third-party UI kit.** All components are owned by the repo. This is an advantage for a premium, consistent identity — and a responsibility to avoid drift.

---

## 2. Primitive inventory (`ui.tsx`)

| # | Component | Props | States / behavior | Gaps |
|---|---|---|---|---|
| 1 | `Button` | `variant: primary \| ghost \| soft \| danger \| danger-ghost`, `size: sm \| lg`, `icon`, `loading`, `block` | loading spinner, disabled | no `asChild`/link variant; primary is a solid fill |
| 2 | `IconButton` | `icon`, `title`, `danger` | hover/active | fixed size; no size prop |
| 3 | `Card` | `children`, `className`, `style` | — | no elevation/variant prop |
| 4 | `CardHead` | `title`, `sub`, `children` (actions) | — | title always renders the accent bar via CSS |
| 5 | `PageHeader` | `title`, `sub`, `children` (actions) | — | no breadcrumbs slot |
| 6 | `Field` | `label`, `required`, `hint`, `error`, `className`, optional `id`, `children` | auto id, linked label, `aria-describedby`, `aria-invalid`, alert errors | single-child linking; multiple controls need explicit ids/labels |
| 7 | `Input` | native input props, forwarded ref | focus ring, disabled | no error/invalid styling prop |
| 8 | `Select` | native select props, forwarded ref | native option colors | no searchable/clearable |
| 9 | `Textarea` | native textarea props | auto min-height | — |
| 10 | `Check` | `checked`, `onChange`, `label`, `disabled` | controlled only | no indeterminate; no radio |
| 11 | `Modal` | `open`, `onClose`, `title`, `subtitle`, `children`, `footer`, `size: lg \\| xl` | focus trap, initial focus, focus restore, Escape, body scroll lock, backdrop click, `aria-modal`, `aria-labelledby` | browser verification is still required for nested/complex dialogs |
| 12 | `DataTable<T>` | `columns`, `rows`, `rowKey`, `onRowClick`, `loading`, `empty`, `footer`, `compact` | loading row, empty row, clickable rows, sticky header (CSS) | no sorting, filtering, selection, bulk actions, column visibility, resize, export |
| 13 | `EmptyState` | `title`, `sub` | icon + text | no action/CTA slot |
| 14 | `Loading` | `label` | spinner + text | no skeletons |
| 15 | `Pagination` | `page`, `pageSize`, `total`, `onPage`, `onPageSize` | prev/next, page size select | no first/last, no page jump, no RTL-aware arrows check |
| 16 | `Money` | `value`, `className`, `bold` | LTR mono, negative red, em dash | currency from formatter |
| 17 | `Qty` | `value` | LTR mono | — |
| 18 | `DateText` | `value`, `time` | LTR mono | no relative time, no timezone label |
| 19 | `Badge` | `tone: ok \| warn \| danger \| info \| primary \| muted` | dot + label | no icon-only, no removable |
| 20 | `StatCard` | `label`, `value`, `hint`, `icon`, `tone`, `delta` | delta arrow + color inversion | no sparkline, no loading skeleton |
| 21 | `Tabs<T>` | `tabs[{id,label,badge}]`, `value`, `onChange` | `role=tablist`, `aria-selected`, RTL-aware arrow keys, Home/End, roving tabindex | tab panels are owned by the page; no built-in panel association |
| 22 | `DetailGrid` | `items[{label,value}]` | responsive grid | — |
| 23 | `SummaryStrip` | `items[{label,value}]` | segmented strip | — |
| 24 | `Alert` | `tone: error \| ok \| info \| warn` | icon + message | no dismiss, no title/actions |
| 25 | `ErrorNote` | `error` | wraps `Alert` | — |

### Providers utilities (not in `ui.tsx`)

- `useApp()` — `lang`, `dir`, `tr(ar,en)`, `toggleLang`, `theme`, `setTheme`, `cycleTheme`.
- `useToast()` — toast API (types `ok \| error \| info`), rendered by `Providers`.
- `useConfirm()` — promise-based confirmation (rendered modal).
- `useT()` — shorthand `tr`.

> These are real and should be reused instead of `window.confirm`/ad-hoc toasts.

---

## 3. Shell & feature components

| Component | Size | Responsibility | Redesign risk |
|---|---|---|---|
| `AppShell` | ~25.6 KB | NAV groups, permission filtering, active state, sidebar collapse, mobile drawer, topbar, quick create, global search, user menu | High — central navigation; change in small steps |
| `Icon` | ~8.5 KB | SVG registry | Low — extend names, don't rename |
| `Providers` | ~6.2 KB | lang/dir/theme/toast/confirm | High — used everywhere |
| `PwaRegister` | ~1.8 KB | SW registration + offline banner | Low |
| `ResourcePage` | ~15.5 KB | Generic CRUD list page (filters, table, modal form) | High — reused by many modules |
| `InvoicePage` | ~46.3 KB | Sales/purchase invoice create/edit, lines, totals, tax | Very high — financial logic |
| `OrdersPage` | ~21.6 KB | Quotes/orders workflow | High |
| `PartyPage` | ~16.9 KB | Customers/suppliers profile + tabs | Medium |
| `HrTabs` | ~32.4 KB | HR sub-navigation | Medium |
| `hr/*Page.tsx` | 11 files, ~2-9 KB each | HR-specific screens/modals | Medium |
| `ProductPicker` | ~8.6 KB | Product search/select with price/stock | High — POS/invoice use |
| `VisitsTab` | ~2.6 KB | Route visits | Low |
| `PrintTemplates` | ~16.7 KB | Thermal/A4 HTML documents | Very high — legal/print output; do not restyle without testing |

---

## 4. CSS component classes (current)

| Area | Classes |
|---|---|
| Layout | `.app`, `.sidebar`, `.main-wrap`, `.topbar`, `.content`, `.page-head`, `.form-grid`, `.row`, `.col-1…12` |
| Navigation | `.side-brand`, `.brand-mark`, `.brand-text`, `.brand-sub`, `.nav-group`, `.nav-group-title`, `.nav-item`, `.nav-badge`, `.side-foot`, `.user-chip`, `.avatar` |
| Buttons | `.btn`, `.btn.ghost`, `.btn.soft`, `.btn.danger`, `.btn.danger-ghost`, `.btn.sm`, `.btn.lg`, `.btn.block`, `.icon-btn`, `.mini-btn`, `.link` |
| Cards | `.card`, `.card-head`, `.card-title`, `.card-sub`, `.card-body`, `.card-actions`, `.panel` (legacy), `.summary-strip`, `.summary-cell` |
| KPI | `.kpi-grid`, `.kpi`, `.kpi-icon`, `.kpi-label`, `.kpi-value`, `.kpi-hint` |
| Forms | `.field`, `.label`, `.input`, `.select`, `.textarea`, `.check`, `.hint`, `.err-text`, `.req`, `.form-section`, `.callout` |
| Tables | `.toolbar`, `.table-wrap`, `.table`, `.num`, `.actions`, `.row-actions`, `.pager` |
| Feedback | `.badge`, `.dot`, `.alert`, `.toast-stack`, `.toast`, `.spinner`, `.loading-box`, `.empty` |
| Overlays | `.modal-backdrop`, `.modal`, `.modal-head`, `.modal-body`, `.modal-foot`, `.tabs`, `.tab`, `.segmented` |
| Data display | `.detail-grid`, `.detail-item`, `.detail-label`, `.detail-value`, `.tree`, `.chart-bars`, `.legend` |
| Auth | `.login-page`, `.login-art`, `.login-form-wrap`, `.login-card`, `.login-feat` |
| Utilities | `.mono`, `.muted`, `.pos`, `.neg`, `.nowrap`, `.flex`, `.between`, `.wrap`, `.gap-*`, `.mt-*`, `.mb-*`, `.text-sm`, `.text-lg`, `.fw-600` |

---

## 5. Component coverage

Legend: ✅ available · 🟡 partial / requires adoption or additional behavior · ❌ not implemented

| # | Component area | Status | Current implementation / gap |
|---|---|---|---|
| 1 | Buttons | ✅ | `Button` |
| 2 | Icon buttons | ✅ | `IconButton` |
| 3 | Inputs | 🟡 | `Input`; invalid styling and error integration should be verified per use |
| 4 | Search inputs | ✅ | `SearchInput` |
| 5 | Selects | 🟡 | Native `Select`; searchable single-select is still pending |
| 6 | Multi-selects | ✅ | `MultiSelect` |
| 7 | Date inputs | 🟡 | `DateInput` wraps the native date input; no custom calendar |
| 8 | Date ranges | ✅ | `DateRange` |
| 9 | Number inputs | ✅ | `NumberInput` |
| 10 | Currency inputs | ✅ | `CurrencyInput` |
| 11 | Textareas | ✅ | `Textarea` |
| 12 | Checkboxes | ✅ | `Check` |
| 13 | Radio buttons | ✅ | `RadioGroup` |
| 14 | Switches | ✅ | `Switch` |
| 15 | Tabs | 🟡 | RTL-aware keyboard navigation exists; pages own their tab panels |
| 16 | Breadcrumbs | ✅ | `Breadcrumbs` |
| 17 | Badges | ✅ | `Badge` |
| 18 | Status indicators | ✅ | `Badge` and semantic status styles |
| 19 | Tooltips | ✅ | `Tooltip` |
| 20 | Dropdown menus | 🟡 | `DropdownMenu`; context-menu behavior is not a separate component |
| 21 | Context menus | ❌ | Not implemented |
| 22 | Dialogs | ✅ | `Modal` with focus management and ARIA semantics |
| 23 | Confirmation dialogs | ✅ | Existing `useConfirm()` flow |
| 24 | Drawers | ✅ | `Drawer` |
| 25 | Toasts | ✅ | Existing `useToast()` |
| 26 | Alerts | ✅ | `Alert` |
| 27 | Cards | ✅ | `Card` |
| 28 | KPI cards | ✅ | `StatCard` |
| 29 | Data tables | 🟡 | `DataTable`; sorting, selection, column visibility, and bulk actions remain pending |
| 30 | Pagination | ✅ | `Pagination` |
| 31 | Filters | 🟡 | `FilterBar`; filter controls are still page-specific |
| 32 | Advanced filter builder | ❌ | Not implemented |
| 33 | Empty states | ✅ | `EmptyState` with action slot |
| 34 | Loading skeletons | ✅ | `Skeleton`, `SkeletonTable` |
| 35 | Error states | ✅ | `ErrorState`, `ErrorNote` |
| 36 | Progress indicators | ✅ | `Progress` |
| 37 | Charts | 🟡 | `ChartCard`, `BarChart`, `LineChart`, `Legend`; advanced charting remains limited |
| 38 | Timelines | ✅ | `Timeline` |
| 39 | Activity feeds | ✅ | `ActivityFeed` |
| 40 | File upload | ✅ | `FileUpload`; verify integration and validation per workflow |

## 6. Duplication & drift observations

1. Toolbars repeat `<input className="search">` + `<select>` + date filters across pages; extract `SearchInput`, `FilterBar`.
2. Status labels are sometimes raw `.badge` classes, sometimes `Badge` component; standardize.
3. Page headers are a mix of `PageHeader` and hand-written markup.
4. Tables are a mix of `DataTable` and hand-written `<table className="table">`; migrate gradually.
5. Inline styles set colors/sizes that bypass tokens (e.g., chart heights are data-driven and fine, but colors should use tokens).
6. Modal lacks accessibility semantics; this is the highest-priority primitive fix.
7. `Money`/`Qty`/`DateText` correctly centralize formatting — reuse them, never format inline.

---

## 7. Extension strategy (no rewrites)

- **Add**, don't replace: new components in `components/ui/` or `components/ui.tsx` with backward-compatible exports.
- Keep existing export names/props; add optional props only.
- New CSS should be layered after the current tokens, or added as semantic classes that reuse existing tokens.
- Migrate pages one module at a time, verifying typecheck/build after each.
- For financial/print components: visual changes only if verified against print output and API DTOs.

---

## 8. Remaining priorities

1. `DataTable`: server-compatible sorting, selection, column visibility, and bulk actions.
2. Searchable single `Select` and advanced filter builder where real workflows need them.
3. DOM-based component tests for the shared primitives.
4. Browser verification of modal focus handling, dropdowns, drawers, and file-upload keyboard behavior.
5. Gradual adoption of shared components across existing pages without changing routes, DTOs, or permissions.

## 9. Design-system layer added (`components/system.tsx`)

Implemented in Phase 3. All are client components, token-based, RTL/LTR and light/dark aware.

| # | Component | Props (summary) | States / behavior |
|---|---|---|---|
| 1 | `SearchInput` | `value`, `onChange`, `placeholder` | clear button, focus ring |
| 2 | `NumberInput` | native input props | mono, LTR, numeric keypad |
| 3 | `CurrencyInput` | `value`, `onChange`, `currency` | format on blur, suffix affix |
| 4 | `DateInput` | native input props | date type, mono |
| 5 | `DateRange` | `from`, `to`, `onChange` | min/max linking |
| 6 | `MultiSelect` | `options`, `value`, `onChange` | popover, outside-click, Escape, ARIA listbox |
| 7 | `Switch` | `checked`, `onChange`, `label` | `role="switch"`, focus ring, disabled |
| 8 | `RadioGroup` | `name`, `value`, `options` | fieldset/legend, native radios |
| 9 | `Tooltip` | `label`, `side` | hover/focus, `title` fallback |
| 10 | `DropdownMenu` | `trigger`, `items` | menu roles, outside-click, Escape |
| 11 | `Drawer` | `open`, `onClose`, `title` | overlay, Escape, scroll lock |
| 12 | `Skeleton` | `width`, `height`, `radius` | shimmer, reduced-motion off |
| 13 | `SkeletonTable` | `rows`, `cols` | layout-matching rows |
| 14 | `Progress` | `value`, `max`, `tone` | `role="progressbar"` |
| 15 | `Timeline` | `items[]` | tone dots, connector line |
| 16 | `ActivityFeed` | `items[]` | alias of Timeline |
| 17 | `ErrorState` | `message`, `onRetry` | alert role + retry |
| 18 | `FileUpload` | `onFiles`, `accept`, `multiple` | drag/drop, keyboard, disabled |
| 19 | `FilterBar` | `children`, `onClear` | shared toolbar |
| 20 | `Breadcrumbs` | `items[]` | `aria-current`, link/none |
| 21 | `ChartCard` | `title`, `sub`, `actions` | card wrapper |
| 22 | `BarChart` | `data[]`, `height`, `format` | `role="img"`, LTR axis |
| 23 | `LineChart` | `data[]`, `height` | SVG line + area, `role="img"` |
| 24 | `Legend` | `items[]` | swatches |

### Upgraded existing primitives

| Component | Upgrade |
|---|---|
| `Modal` | focus trap, initial focus, focus restore, `aria-modal`, `aria-labelledby`, Escape |
| `Field` | auto `htmlFor`/`id`, `aria-describedby`, `aria-invalid`, `role="alert"` errors |
| `EmptyState` | `icon` + `action` slots |
| `Tabs` | arrow-key navigation (RTL-aware), roving tabindex |

### Still pending (do not claim complete)

- `DataTable` sorting, row selection, bulk actions, column visibility, export.
- Advanced filter builder.
- Date picker **calendar** (native date input only).
- Searchable single `Select` (multi-select exists).
- Component unit tests (requires a DOM test setup not currently installed).
