# accounting-finance

**Domain:** Chart of accounts, journal entries, general ledger, trial balance, financial statements and period closing.

## When to use

Use this skill when creating or modifying accounting functionality: accounts, journal entries, ledger, trial balance, income statement, balance sheet, cash flow, cost centers, financial periods, period closing, or financial reports.

## Actual implementation (from code)

- **Module:** `apps/api/src/modules/accounting/` with subfolders: `accounts`, `approvals`, `assets`, `budgets`, `dto`, `journal`, `opening-balances`, `recurring`, `reports`, `year-end`.
- **Schema models:** `Account`, `JournalEntry`, `JournalLine`, `RecurringJournal`, `RecurringJournalLine`, `FiscalPeriod`, `Currency`, `Setting`, `FixedAsset`, `AssetDepreciation`, `Budget`, `ApprovalRequest`.
- **Account types:** `ASSET`, `LIABILITY`, `EQUITY`, `REVENUE`, `EXPENSE`. Normal balance: `DEBIT` or `CREDIT`.
- **Entry status:** `DRAFT` | `POSTED`. Posted entries are protected; corrections use reversal entries (`JournalEntry.reversesId`).
- **Idempotency:** `JournalEntry.idempotencyKey @unique` prevents duplicate postings.
- **Amounts:** `JournalLine.debit` / `credit` are `@db.Decimal(18, 2)`.
- **Currency:** base currency is EGP (`DEFAULT_CURRENCY=EGP`), `JournalEntry.currency` defaults to `"EGP"`, `exchangeRate @db.Decimal(18, 6)`.
- **Fiscal periods:** `FiscalPeriod` with `status` OPEN/CLOSED, per-organization unique on `(organizationId, startDate, endDate)`.
- **Reports:** `apps/api/src/modules/reports/` — `ledger-reports`, `statements`, `trade-reports`, `inventory-reports`, `profitability`, `aging-report`, `dashboard`, `exporters`, `export-tables`.
- **Engine:** `packages/accounting-engine/` uses `decimal.js` for safe decimal arithmetic.

## Accounting rules (must hold)

1. **Debits must equal credits** for every posted journal entry. Enforced by migration `0035_balanced_entry_guard` (DB trigger/check).
2. **Posted entries are protected.** `JournalEntry.status = POSTED` rows cannot be edited directly; corrections use a reversal entry referencing the original via `reversesId`.
3. **Prevent duplicate postings.** `idempotencyKey` unique constraint on `JournalEntry`.
4. **Period closing:** `FiscalPeriod.status` = CLOSED blocks new postings to that period. Reopening requires `reopenedById`, `reopenedAt`, `reopenReason` and an audit log entry.
5. **Complete audit trail:** every journal entry references `createdById` / `postedById` / `postedAt`.

## Acceptance criteria

- [ ] Every posted journal entry has `SUM(debit) = SUM(credit)` across its lines.
- [ ] Posted entries cannot be updated or deleted directly; only reversal entries are allowed.
- [ ] `idempotencyKey` prevents duplicate journal entries for the same `(source, sourceId)`.
- [ ] Closed fiscal periods reject new journal entries.
- [ ] Period reopening records who, when, and why, plus an audit log entry.
- [ ] Trial balance, income statement, balance sheet, and cash flow reports exist and reconcile.
- [ ] `packages/accounting-engine` uses `decimal.js`, never native JS number for money.
- [ ] `npm run typecheck` and relevant tests pass.

## Testing requirements

- [ ] Run `apps/api/test/accounting.e2e.spec.ts`, `apps/api/test/ledger-integrity.e2e.spec.ts`, `apps/api/test/year-end.e2e.spec.ts`, `apps/api/test/opening-balances.e2e.spec.ts`, `apps/api/test/recurring-journals.e2e.spec.ts`.
- [ ] Run `apps/api/src/modules/accounting/**/*.spec.ts` (approval-policy, journal-posting, budgets, fixed-assets).
- [ ] Verify balanced-entry guard via DB-level test.

## Related skills

- `erp-architecture` — where accounting fits vs. treasury/inventory.
- `postgres-prisma` — Decimal columns, transactions, tenant scoping on journal entries.
- `treasury-banking` — vouchers post to journal entries; cashboxes map to GL accounts.
- `inventory-warehouse` — stock postings create journal lines.
- `hr-management` — payroll runs post to journal entries.
- `testing-qa` — accounting tests.