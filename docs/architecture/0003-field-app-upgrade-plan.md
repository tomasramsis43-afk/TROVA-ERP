# ADR 0003 — Field (technician/representative) mobile app upgrade plan

**Status:** Proposed plan. Nothing in this document is implemented.
**Goal:** make the Expo field app much stronger for a water-filter distribution and maintenance business in Egypt, along four tracks chosen by the owner: water-filter features, reliability/offline, design and usability, performance and quality.

## 1. Current state (from reading `apps/mobile`)

About 8,300 lines of TypeScript, 25 screens, SQLite outbox, Expo 52 / React Native 0.76.

**Already strong (keep and build on):**
- Sync is push-then-pull with idempotent operation ids; a snapshot is stored only when no operation is pending (checked atomically), delta catalogue sync, results persisted after every batch.
- Auth: tokens in SecureStore, refresh tokens rotate, concurrent refreshes share one call, PIN lock, sign-out revokes server-side.
- Background sync, receipt printing, barcode scanning, stocktake, van stock, custody, end-of-day closing, route and visits, notifications center.
- Arabic RTL through `I18nManager`, dark theme, Cairo font, almost no physical left/right style props (2 found), zero `TODO` and zero `any` in non-test code, core logic covered by spec files.

**Gaps found (each one is evidence, not opinion):**

| # | Finding | Evidence | Consequence |
|---|---|---|---|
| G1 | No navigation stack. One `Tab` union in `App.tsx` picks the screen. | 25 screens, no navigation library in `package.json`. | No back history or deep links. |
| G2 | No Android hardware back handling. | No `BackHandler` anywhere in `src` or `App.tsx`. | The back button likely leaves the app instead of going to the previous screen. To be confirmed on a device. |
| G3 | Many lists are plain `ScrollView`. | 61 `ScrollView` vs 13 `FlatList` in screens. | Long customer or product lists can be slow. Each screen must be checked before changing. |
| G4 | No shared data layer. | 171 `useState`, no store or query cache. | Screens reload their own data; changes in one screen reach others only by re-reading. |
| G5 | Operation types cover only `SALE`, `RETURN`, `COLLECTION`, `EXPENSE`, `VISIT`, `CUSTOMER`, `STOCKTAKE`. | `OpType` in `src/core/outbox.ts`. | No way to record a maintenance visit, filter-stage change, parts used, or installment collection offline. |
| G6 | Tests cover core logic only. | Spec files under `src/core` and `src/sync`; none for screens. | UI regressions are caught only by hand. |
| G7 | No device verification yet. | `docs/KNOWN_LIMITATIONS.md`: camera scanning, SQLite crash safety, Arabic PDF, RTL, offline sync need physical-device passes. | Reliability claims remain unproven. |
| G8 | No OS push notifications. | `docs/KNOWN_LIMITATIONS.md`. | Technician learns of new visits only when the app syncs. |

Not run for this plan: the mobile test suite on this copy (dependencies are not installed here), and the app on a device or emulator.

## 2. Plan in four phases

Order matters: Phase A is independent and can start immediately; Phase B needs the backend from [ADR 0002](0002-contracts-and-installments.md) and the maintenance-schedule design.

### Phase A — Foundation (reliability, performance, navigation)
- **A1 Navigation:** replace the `Tab` state with a real stack plus bottom tabs, with Android back handled at every level and unsaved forms protected by a discard prompt. Recommendation: `@react-navigation/native` (works in Expo 52, supports deep links for notification taps).
- **A2 Lists:** move long lists (customers, products, receipts, notifications, visits) to virtualized lists with stable keys; measure before and after on a mid-range Android device.
- **A3 Data layer:** one small hook layer over SQLite so screens subscribe to data instead of each reloading it.
- **A4 Safety nets:** a top-level error boundary with a recoverable screen; a clear "needs attention" view for operations the server rejected, with the reason and a retry or discard action (rejected operations must never disappear silently).
- **A5 Push notifications** for new assigned visits (needs a device-token endpoint and FCM configuration; API change, client updated together).

### Phase B — Water-filter field features (depends on ADR 0002 and the maintenance design)
- **B1 Today's visits:** the customer-service-assigned list for the day, ordered, with call and map actions, status per stop, and next-stop card.
- **B2 Maintenance visit:** record which stages were changed (5-stage or 7-stage model per customer), parts used (deducted from van stock), problem notes, before/after photos, customer signature or confirmation, and the next due date.
- **B3 Contract and installments:** contract view with the schedule, collect an installment (creates the receipt, prints it), see overdue amounts; the technician can propose but not silently change a schedule (editing stays a permissioned action).
- **B4 Customer filter history:** installed device, stage replacement dates, and what is due next.
- **B5 Custody (عهدة):** acknowledge goods and cash received at start of day, running balance during the day, and the end-of-day settlement preview built on the existing closing flow.
- New operation types for sync (names to be settled with the API design): maintenance visit, installment collection, custody acknowledgement. Each is idempotent by operation id like the existing ones.

### Phase C — Design and usability
- Larger touch targets (at least 48 dp), one-hand-reachable primary actions at the bottom, and a home screen that answers "what is my next stop and how much do I still need to collect".
- Consistent loading skeletons, empty states, and error states on every screen; no decorative controls (every control works or says why it cannot).
- Arabic first: Arabic-Indic or Latin numerals as a setting, right-to-left review of every screen, long Arabic names without clipping, readable in sunlight (contrast check on both themes).
- Haptic and sound feedback on scan and save; fewer taps for the common flows (collect, change filter, close day).

### Phase D — Quality and verification
- Component tests for the main screens with React Native Testing Library; keep the existing core tests.
- A short device test script run on a physical Android phone before each release: offline sale, offline maintenance visit, airplane-mode sync, app kill during save, Arabic print, camera scan, low-memory.
- Performance budget: cold start, time to first list render, and sync time for a large catalogue, measured and recorded in `docs/CURRENT_STATUS.md` only after they were actually measured.
- CI keeps `npm run typecheck`, `npm test` and the web/API route audit green; no change here weakens them.

## 3. Constraints that apply to all phases
- API routes and DTOs change only when the feature requires it, and the web and mobile clients are updated together (repository rule).
- No mock data in production screens; a missing endpoint shows an explicit unavailable state.
- Money uses Decimal helpers, never floating point. Authorization, organization and branch scoping stay enforced by the backend.
- Product name stays neutral until the owner chooses one.

## 4. Decisions needed
1. **Navigation library:** approve `@react-navigation/native` (recommended), or keep the custom approach with a small stack.
2. **Platforms:** Android only for now, or iOS as well (affects testing effort and push setup).
3. **Start order:** begin Phase A now while the contracts backend is built, or wait and build A and B together.
