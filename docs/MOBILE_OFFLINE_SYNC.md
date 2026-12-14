# Mobile offline and sync design (as implemented)

- Every financial action is saved locally by `saveOperation`: outbox row + receipt + van stock in ONE SQLite
  transaction. The operation id (`opId`, UUID) is created once and is the server's idempotency key (`sync:<opId>`).
- All SQLite writes pass through one serial queue (`core/serial.ts`).
- Sync (`sync/syncEngine.ts`): push pending operations oldest first in batches of 100; apply the server's answer per
  operation (`APPLIED`/`DUPLICATE` delete, `REJECTED` flag with reason, `RETRY`/missing keep and count an attempt);
  only then pull a snapshot. The snapshot is stored only if nothing is pending (checked inside the write transaction).
- HTTP 200 is not treated as success; each operation's own result decides.
- `startAutoSync` runs on reconnect **and when the app returns to the foreground** (`AppState`), with one shared run
  for button/timer/reconnect/foreground; backoff starts at 5 s and doubles to 5 min.
- States shown: LOCAL_PENDING, SYNCING, RETRY_PENDING, SERVER_REJECTED. Accepted operations leave the queue
  (receipts stay 30 days). Rejected operations can be retried from the Sync screen with the **same** `opId`, so a
  retry can only produce APPLIED/DUPLICATE, never a second document. Discarding is explicit and user-driven.
- Server-side idempotency and the `RouteVisit` unique key `(representative, customer, visitDate)` are the final
  guarantee against duplicates. The phone's duplicate check is advisory and asks before re-logging.
- CONFLICT does not exist: final money/stock decisions are made by the server (rejections are shown).
- Day closing is online-only and blocked while any operation is unsent.
- Session: tokens in SecureStore; sign-out also calls `POST /auth/logout` to revoke the server session when online;
  an explicit 401/403 shows login, a network failure does not; the outbox is never touched by logout or expiry.
- OS-level background sync (`src/sync/backgroundSync.ts`, `expo-background-fetch`): registered after sign-in,
  unregistered on sign-out, at most every 15 minutes, and it shares `runSync()` with the foreground so runs never
  overlap. It does nothing when no session exists. The OS never guarantees background execution; manual sync and
  reconnect/foreground sync remain the reliable paths. Changing native modules needs a new EAS build, not just an
  OTA update.
- Not implemented: payload compression and server push notifications.
- Server-side validation limits are mirrored on the client (money 2 decimals, quantities 4, text max lengths) so an
  offline operation is not permanently rejected just because of a client-side typo.
