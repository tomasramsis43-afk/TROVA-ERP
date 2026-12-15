# Mobile field app — representative workspace (as implemented)

Target: a working field operations app for sales representatives, not a set of decorative screens.
Stack: Expo 52 / React Native 0.76 / TypeScript, offline-first SQLite + idempotent sync.
Languages: Arabic (RTL) and English (LTR), Cairo font, dark/light via the system theme.

## What is actually implemented

### Today dashboard (`src/screens/TodayScreen.tsx`)

Built from real local data by the pure model in `src/core/dashboard.ts`:
rep name, date, connectivity/sync chip, cash sales, credit sales, total sales, collections,
returns (good/damaged), expenses, net cash, invoice count, visits done/remaining, route progress,
goods remaining in the van (priced with approved prices), pending operations, last operation,
target progress, alerts, an 8-bucket sales chart and an exact BigInt comparison with yesterday.
Local pending operations are reported separately from figures derived from saved receipts.

### Customers (`src/screens/CustomersScreen.tsx`, `CustomerDetailScreen.tsx`)

- Arabic-normalized, debounced search by Arabic/English name, code, phone; barcode search is on the product picker.
- Categories computed only from data the phone has: new, over credit limit, not visited, due, active.
  Accounting "overdue" is **not** invented: the snapshot has no due dates.
- Detail screen: balance/limit, online statement and aging, customer-specific prices, last visit/invoice/collection,
  return history, notes, photo, call, WhatsApp and map links, and direct sale/collection/visit actions.

### Visits and route (`src/screens/VisitScreen.tsx`, `RouteScreen.tsx`)

- Outcome, note and date, duplicate-visit guard with an explicit re-log confirmation (the server upserts by
  `(representative, customer, date)`).
- Route screen orders customers by the server's `routeSequence`, shows completion, pending and visited lists,
  and at-risk customers. It is a plain checklist and works with no map service.

### Sales, collections, returns (`SaleScreen.tsx`, `CollectionScreen.tsx`, `ReturnScreen.tsx`)

- Sale: customer card with balance/limit, retail/wholesale price list (server-approved), unit conversion,
  customer-specific prices, live van stock, shortage and credit-limit checks, invoice preview, save-once guard,
  local atomic save and on-screen reference. The server recomputes all prices, tax and accounting entries.
- Collection: normalized customer picker, exact money input, note, date, receipt number, pending flag and history.
- Return: good/damaged condition, reason note (server `note` field), local van-stock projection only for good goods.

### Contracts and installments (`ContractsScreen.tsx`, `ContractScreen.tsx`, model in `src/core/contracts.ts`)

- The sync snapshot carries `contracts`: the open contracts of the technician's customers, with each unpaid installment
  and each planned maintenance visit (and the cartridges it changes).
- **Contracts screen** (More menu): installments due within a week, maintenance visits due within two weeks (overdue
  first), and every open contract with what is left on it. The Today screen shows a card when something is due today.
- **Contract screen** (also from the customer file): what is left, the next installment, open installments, planned visits.
  - *Collect installment* saves a `CONTRACT_COLLECTION` operation and a collection receipt, so it counts in the day's
    collections and the cash expected at closing. The amount cannot exceed what is left.
  - *Visit done* saves a `CONTRACT_VISIT` operation for the chosen day (today by default; never in the future).
  - Both work offline. Until the server accepts them, the phone deducts its own pending collections (earliest
    installment first, as the server does) and hides visits it already confirmed.
- On the server, the collection always goes into the technician's own custody, and the visit is always recorded as
  theirs. Both are refused for a contract that is not one of their customers'.

### Filters and cartridge schedule (`CustomerFilters.tsx`, `CartridgesScreen.tsx`, model in `src/core/filters.ts`)

- The snapshot carries `filters`: the active filters installed at the technician's customers, with every stage's interval,
  last change and next change.
- **Customer file:** a card per installed filter listing each cartridge stage (last change, next change, overdue / soon / OK),
  and *Record a cartridge change*: pick the stages (the due ones are pre-ticked), the day and a note. It is saved as a
  `FILTER_CHANGE` operation and sent with the next sync; no money is involved.
- **Cartridge schedule screen** (More menu): filters with a cartridge due within two weeks or overdue, soonest first; a row opens the customer.
- The phone recomputes each stage from its own pending changes (the next change counts from the last change, or the installation day,
  exactly as the server does) until the server accepts them.
- On the server the change is recorded as the technician's, and only for a customer they serve.

### Van stock, expenses, day close (`VanStockScreen.tsx`, `ExpenseScreen.tsx`, `CloseDayScreen.tsx`)

- Van stock is read-only from the snapshot, with low-stock filter and a local movement history; no local stock write.
- Expenses are saved as an operation **and** a receipt, so they appear in day totals and expected cash.
- Close day is online-only, blocked while operations are pending, and uses exact BigInt differences that match
  the server DTO (money 2 decimals, quantities 4 decimals).

### Notifications, sync and tools

- Notification center: locally derived notices with unread persistence, mark-as-read and deep links to sync/van/close/today.
  These are **not** push notifications: the API has no FCM/APNs integration or device-token endpoint.
- Sync screen: pending/rejected lists, last successful sync, manual run, and retry of rejected operations with the
  same `opId` (idempotent).
- Performance report and commission come from `/sync/me/report`; commission rules are server-owned.
- Monthly target remains a **local** SecureStore value because the API has no target model/endpoint. This is a
  documented gap, not a server-backed target.

## Data sources (all offline-first)

| Element | Source |
| --- | --- |
| Customers, balances, credit limits, prices, route order, van stock | `GET /sync/pull` snapshot in SQLite |
| Today's server visits | `visitsToday` in the snapshot |
| Sales/collections/returns/expenses | local receipts (`receipts`), saved atomically with the outbox |
| Pending/rejected operations | local outbox (`outbox`) |
| Custody balance | representative profile from the snapshot |
| Installed filters and cartridge schedule | `filters` in the snapshot, plus this phone's pending `FILTER_CHANGE` operations |
| Open contracts: installments and maintenance visits | `contracts` in the snapshot, minus this phone's pending contract operations |
| Statement, aging, period report, closing preview/close | direct API calls, online only |

## Verification

`npm run typecheck --workspace @erp/mobile`, `npm test --workspace @erp/mobile` (105 tests) and
`npx expo export --platform android` pass on the audit commit. No physical-device run has been performed;
real-device verification is still required before field use.

## Customer location on the map

The customer file has a pin button that reads the phone's GPS and queues a `CUSTOMER_LOCATION` operation (offline-safe, idempotent). The server accepts it only for customers the technician serves (same rule as filters) and keeps the latest point with the time it was set; the snapshot returns `latitude`/`longitude` so the next technician sees it. The map button opens Google Maps at the saved point, or searches the written address when no point exists. Weak GPS accuracy (over 100 m) asks before recording. Needs the location permission (added through the `expo-location` config plugin), so it ships with a new APK.

## Signing contracts and installing filters

From the customer file the technician signs a new contract (`CONTRACT_SIGN`, needs `contracts:sign_in_field`):
- **Device on installments**: items from their own van at the customer's price, optional filter model to install (its cartridge schedule starts on the contract day), months, down payment and first due date. The phone shows an estimate of the installments.
- **Maintenance**: one of the customer's installed filters and the contract value.

The server adds the van warehouse, the technician's custody box (down payment) and the technician as the originating technician; any price, warehouse, account or origin the phone sends is refused. The operation id is the contract's idempotency key, so a retry never signs twice. The contract invoice earns the contract commission only: the daily closing skips it for sales commission.

`FILTER_INSTALL` records a filter installed outside a contract, for a served customer, not in the future. The snapshot carries `filterModels` for both screens. A new customer added on the phone can carry the technician's GPS position.

`FILTER_REMOVE` takes a filter away from a served customer (the filter card's *Remove filter*, after a confirmation); the phone hides it at once and the server stops its cartridge schedule. Confirming a contract maintenance visit checks the van for one cartridge per changed stage that is linked to a product and refuses when one is missing; the server then takes them out of the van at cost. The contract screen (next installment) and the cartridge schedule have a *Remind on WhatsApp* button that opens WhatsApp with the reminder written, for Egyptian mobile numbers only. "Today" on the phone is the phone's local date.

## Push notifications

After sign-in the phone asks for notification permission and registers its Expo push token (`POST /push/devices`); sign-out removes it (`POST /push/devices/remove`). The server notifies the technician when a plan is sent or a sent plan changes, and once each morning with today's plan stops, installments due (and overdue) and maintenance visits due. Tapping a notification opens the Today screen. Android delivery goes through Firebase: `google-services.json` is never committed; EAS builds receive it as the secret file variable `GOOGLE_SERVICES_JSON` (environments `preview` and `production`), and the FCM V1 service-account key is uploaded in the Expo project's Android credentials. Because this adds a native module, the app version moved to 0.3.0: over-the-air updates for 0.3.0 reach only the new APK, and phones on 0.2.0 keep their updates.
