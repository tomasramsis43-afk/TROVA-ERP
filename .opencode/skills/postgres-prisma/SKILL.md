# postgres-prisma

**Domain:** PostgreSQL, Prisma, migrations, indexing, transactions, concurrency and database optimization.

## When to use

Use this skill when changing `apps/api/prisma/schema.prisma`, creating or editing migrations, writing Prisma queries, tuning indexes, or reasoning about database concurrency and integrity.

## Actual schema facts (from code)

- Provider: `postgresql`, URL from `env("DATABASE_URL")`.
- Generator: `prisma-client-js`.
- **Multi-tenancy:** every business table has `organizationId String? @default(dbgenerated("default_org_id()"))`. The SQL function `default_org_id()` must exist in the database (created by migrations). PrismaService middleware enforces scoping at runtime too.
- **Money:** all monetary fields are `@db.Decimal(18, 2)` or `@db.Decimal(18, 4)` — never Float/Real/Double. `StockBalance.quantity`, `JournalLine.debit/credit`, `Voucher.amount`, `PayrollLine.netPay`, etc.
- **Append-only:** `StockMovement` (quantity signed: positive = in), `JournalEntry` (posted protected, corrections via reversal), `AuditLog` (append-only, DB trigger in migration).
- **Idempotency:** `idempotencyKey @unique` on `JournalEntry`, `StockMovement`, `StockTransfer`, `GoodsReceipt`, `GoodsIssue`, `SalesInvoice`, `PurchaseInvoice`, `Voucher`, `Cheque`, `EmployeeAdvance`, `CommissionEntry`, `SyncOperation`.
- **Migrations present:** 0001_baseline … 0040_employee_insurance_profile (see `apps/api/prisma/migrations/`). Migration lock file: `migration_lock.toml`.

## Database safety rules (never violate)

- Never drop production databases or tables.
- Never reset a database to hide migration errors.
- Never delete user data.
- Never rewrite historical migrations carelessly — add new migrations instead.
- Never store financial amounts in floating-point types; always `Decimal`.
- Always use transaction boundaries for multi-table writes (sales posting, payroll, stock movements).

## Migration guidelines

- Create migrations with `prisma migrate dev` (local) or `prisma migrate deploy` (production).
- After adding a migration, run `prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code` to verify the schema matches migrations exactly.
- Include rollback/down SQL where safe; document irreversible steps.
- Seed scripts must be idempotent (re-running must not duplicate data).

## Indexing and concurrency

- Existing indexes cover: foreign keys, `organizationId`, `status`, `entryDate`, `movementDate`, `voucherDate`, `invoiceDate`, `partyType+partyId`, `source+sourceId`, `userId+createdAt`.
- For new high-write tables (stock movements, journal lines), add indexes on `(organizationId, movementDate)` and `(productId, warehouseId, movementDate)` patterns already used.
- Use `prisma.$transaction` for operations touching more than one table (e.g. posting a sales invoice creates sales lines + stock movement + journal entry + voucher).
- Avoid long-running transactions; keep them to the minimal write set.

## Acceptance criteria

- [ ] `schema.prisma` is valid and `prisma validate` passes.
- [ ] New migrations apply cleanly on a fresh database (`prisma migrate dev`).
- [ ] `prisma migrate diff --exit-code` shows no drift between migrations and schema.
- [ ] All new tables have `organizationId` and appropriate indexes.
- [ ] All monetary columns use `@db.Decimal`.
- [ ] New multi-table writes are wrapped in `prisma.$transaction`.
- [ ] Migration history is additive only; no existing migration files modified.

## Testing requirements

- [ ] Run `apps/api/test/db-integrity.spec.ts` and `apps/api/test/ledger-integrity.e2e.spec.ts`.
- [ ] Run `apps/api/test/negative-stock.e2e.spec.ts` for stock concurrency.
- [ ] Run `npm run typecheck` in `apps/api`.

## Related skills

- `erp-architecture` — where tables fit in module boundaries.
- `accounting-finance` — journal entry and ledger integrity rules.
- `inventory-warehouse` — stock movement append-only rules.
- `treasury-banking` — voucher and cheque transaction boundaries.
- `testing-qa` — database tests.