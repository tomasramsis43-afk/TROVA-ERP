# treasury-banking

**Domain:** Cashboxes, bank accounts, receipts, payments, transfers, checks and bank reconciliation.

## When to use

Use this skill when creating or modifying treasury functionality: cashboxes, bank accounts, receipt vouchers, payment vouchers, transfers, incoming/outgoing cheques, cheque statuses, bank reconciliation, cashbox closing, or accounting integration for treasury documents.

## Actual implementation (from code)

- **Module:** `apps/api/src/modules/treasury/` — `treasury.controller.ts`, `treasury.module.ts`, `treasury.service.ts`, `vouchers.service.ts`, `cheques.service.ts`, `cashbox-closing.service.ts`, `approvals.service.ts`, `reconciliation.service.ts`, `bank-posting.ts`, `dto/treasury.dto.ts`.
- **Schema models:** `FinancialAccount`, `CashboxClosing`, `Voucher`, `Cheque`, `BankReconciliation`, `ReconciledLine`, `CreditOverride`.
- **Financial account kinds:** `CASHBOX` | `BANK`. Each owns a dedicated postable GL account (`glAccountId @unique` referencing `Account`).
- **Voucher types:** `RECEIPT` | `PAYMENT` | `TRANSFER`. `Voucher.status` = `POSTED` | `CANCELLED`. `Voucher.idempotencyKey @unique`. Each voucher posts a journal entry (`journalEntryId`).
- **Cheque direction/status:** `INCOMING` | `OUTGOING`; `PENDING` | `SETTLED` | `BOUNCED`. `Cheque.idempotencyKey @unique`. Open/settle journal entries tracked (`openJournalEntryId`, `settleJournalEntryId`).
- **Cashbox closing:** end-of-day count vs ledger balance; `difference` posted with a reason; at most one POSTED closing per `(financialAccountId, closingDate)`.
- **Treasury permissions:** `apps/api/src/modules/treasury/treasury-permissions.spec.ts`, `treasury-validation.spec.ts`.

## Treasury rules

1. **Every voucher posts to accounting.** `Voucher.journalEntryId` links to a posted `JournalEntry`. Cashbox/bank balance always comes from posted journal lines, not a stored balance column.
2. **Idempotency.** `Voucher.idempotencyKey @unique`, `Cheque.idempotencyKey @unique`.
3. **Cheque lifecycle:** PENDING → SETTLED (settle journal entry) or BOUNCED. Reverse the open entry when bouncing.
4. **Cashbox closing:** one posted closing per account per date; differences require a reason and are posted as journal entries.
5. **Branch scope:** treasury documents may only touch cashboxes/bank accounts of the actor's branch (enforced in `PrismaService.assertFinancialAccountWrites`).

## Acceptance criteria

- [ ] Every receipt/payment/transfer voucher creates a balanced journal entry.
- [ ] Voucher and cheque `idempotencyKey` prevents duplicate posting on retry.
- [ ] Cheque can move PENDING → SETTLED or BOUNCED only; reverse open entry on bounce.
- [ ] At most one POSTED `CashboxClosing` per `(financialAccountId, closingDate)`.
- [ ] Branch users cannot write to financial accounts outside their branch.
- [ ] Bank reconciliation matches statement lines to journal lines; each journal line reconciled at most once (`ReconciledLine.journalLineId @id`).
- [ ] `npm run typecheck` and treasury tests pass.

## Testing requirements

- [ ] Run `apps/api/test/treasury.e2e.spec.ts`, `apps/api/test/cashbox-closing.e2e.spec.ts`.
- [ ] Run `apps/api/src/modules/treasury/*.spec.ts` (approvals, bank-posting, treasury-permissions, treasury-validation, reconciliation-statement).
- [ ] Verify voucher-to-journal-entry integration end-to-end.

## Related skills

- `accounting-finance` — journal entries, GL, period closing.
- `postgres-prisma` — Decimal amounts, transactions, tenant/branch scoping on financial accounts.
- `inventory-warehouse` — stock receipts/issues may create treasury vouchers.
- `hr-management` — advances and payroll create treasury vouchers.
- `rbac-security` — treasury permissions are backend-enforced.