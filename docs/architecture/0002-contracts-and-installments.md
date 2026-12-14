# ADR 0002 — Customer contracts and installments (water-filter business)

**Status:** Proposed design. Nothing in this document is implemented.
**Scope of this ADR:** the contract and installment layer only. Periodic maintenance scheduling, technician daily dispatch, and technician custody settlement are separate follow-up designs (see "Out of scope").

## 1. Business flow being modelled

1. A customer signs a **contract** for either a **filter purchase** (device) or a **maintenance contract** (service).
2. The contract fixes: the device or service value, the **number of months** over which the customer pays, and the **down payment** (المقدم).
3. A contract is originated by one of two parties:
   - **the company** (customer came to the company directly), or
   - **a technician** who brought the customer and earns a **commission**.
4. The remaining balance after the down payment is paid in monthly **installments**, collected either at the company or by the technician in the field.

## 2. What the repository already provides (verified by reading the code)

| Need | Existing building block |
|---|---|
| Customer receivable | Customers have no balance column. The receivable is derived from posted journal lines on the party account (see `AgingReportService`). |
| Credit sale with an up-front payment | `SalesInvoice` with `paymentKind = CREDIT` and `paidAmount` (the up-front part). Posting is idempotent through `idempotencyKey`. |
| Cash collection | `Voucher` of type `RECEIPT` with `partyType = CUSTOMER`, `partyId`, optional `representativeId`, idempotent. |
| Technician | `Representative`, which owns a custody cash box (`financialAccountId`), a `Vehicle`, and a `Route`. |
| Commission | `CommissionRule` (bases `SALES`, `COLLECTIONS`, `MARGIN`) and `CommissionEntry` with a unique `sourceKey`, so a source is never commissioned twice. |
| Daily van/cash settlement | `ClosingService` (`RepClosing`), already reconciles van stock and custody cash. |

**Gap found:** `Product` has no service/non-stock type, and `SalesInvoice` requires a warehouse. A maintenance contract therefore cannot be invoiced without a decision (see open question Q1).

## 3. Core design decision

**The contract and its installment schedule are a payment plan layered over the existing accounting. They never post journal entries themselves.**

- Signing the contract creates exactly one `SalesInvoice` (CREDIT) through the existing sales posting path. That invoice posts the receivable, revenue, VAT and stock/COGS exactly as any other credit sale. The down payment is the invoice's `paidAmount`.
- Each installment collection is an ordinary `RECEIPT` voucher against the customer, created through the existing voucher service. The installment row only records *which voucher paid it*.
- Consequently the customer's balance, the aging report, the trial balance, and the audit trail stay correct without a second source of truth, and no accounting invariant is bypassed.

Rejected alternative: posting installment accruals as separate journal entries. It would duplicate the receivable already posted by the invoice and break reconciliation.

## 4. Proposed data model (Prisma, new migration `0047_contracts`)

All new tables carry `organizationId` (default `default_org_id()`) and `branchId` like their siblings, and are indexed on them.

```prisma
enum ContractKind   { DEVICE_SALE MAINTENANCE }
enum ContractStatus { DRAFT ACTIVE COMPLETED CANCELLED DEFAULTED }
enum ContractOrigin { COMPANY TECHNICIAN }
enum InstallmentStatus { PENDING PARTIAL PAID CANCELLED }

model Contract {
  id               String         @id @default(uuid())
  number           Int            @unique @default(autoincrement())
  kind             ContractKind
  status           ContractStatus @default(DRAFT)
  customerId       String
  origin           ContractOrigin
  /// Required when origin = TECHNICIAN: the technician who brought the customer.
  originRepresentativeId String?
  contractDate     DateTime       @db.Date
  /// Value of the device or of the service, before the down payment.
  totalValue       Decimal        @db.Decimal(18, 2)
  downPayment      Decimal        @default(0) @db.Decimal(18, 2)
  /// totalValue - downPayment, stored so reports do not recompute it.
  financedAmount   Decimal        @db.Decimal(18, 2)
  months           Int
  firstDueDate     DateTime       @db.Date
  salesInvoiceId   String?        @unique
  idempotencyKey   String         @unique
  note             String?
  cancelReason     String?
  cancelledAt      DateTime?
  createdById      String?
  createdAt        DateTime       @default(now())

  installments ContractInstallment[]
  @@index([customerId, status])
  @@index([originRepresentativeId])
  @@index([status, firstDueDate])
}

model ContractInstallment {
  id          String            @id @default(uuid())
  contractId  String
  sequence    Int
  dueDate     DateTime          @db.Date
  amount      Decimal           @db.Decimal(18, 2)
  paidAmount  Decimal           @default(0) @db.Decimal(18, 2)
  status      InstallmentStatus @default(PENDING)

  contract    Contract @relation(fields: [contractId], references: [id])
  payments    ContractInstallmentPayment[]
  @@unique([contractId, sequence])
  @@index([dueDate, status])
}

/// Links one receipt voucher to the installment(s) it settles.
model ContractInstallmentPayment {
  id            String   @id @default(uuid())
  installmentId String
  voucherId     String
  amount        Decimal  @db.Decimal(18, 2)
  createdAt     DateTime @default(now())

  installment ContractInstallment @relation(fields: [installmentId], references: [id])
  @@unique([installmentId, voucherId])
  @@index([voucherId])
}
```

Notes:
- Devices on a `DEVICE_SALE` contract are the lines of the linked invoice, not duplicated on the contract.
- A `Contract` is never deleted; cancellation is a status with a reason, like invoices and vouchers.

## 5. Behaviour and invariants

1. **Money math** uses the accounting engine's Decimal helpers only, never JS floats.
2. **Schedule generation:** `financedAmount` is split into `months` installments rounded to 2 decimals; the rounding remainder goes to the **last** installment so the installments always sum exactly to `financedAmount`. Due dates step one calendar month from `firstDueDate` (end-of-month clamped).
3. **Validation:** `0 <= downPayment <= totalValue`; `months >= 1`; if `downPayment == totalValue` there are no installments and the contract is `COMPLETED` on activation; `originRepresentativeId` is required iff `origin = TECHNICIAN`; the customer and the representative must belong to the caller's organization and branch scope.
4. **Activation** (`DRAFT` to `ACTIVE`) is one database transaction: create the credit sales invoice (down payment as `paidAmount`), create installments, accrue commission. A retried request with the same `idempotencyKey` returns the original contract.
5. **Collecting an installment** creates a `RECEIPT` voucher (reusing the voucher service, so cash-box/custody rules apply; a technician's collection goes to the custody box) and inserts `ContractInstallmentPayment` rows. Installment `paidAmount`/`status` update in the same transaction. Overpayment is applied to the next installments in due-date order (FIFO), consistent with the existing collection allocation preview.
6. **Cancelling a contract** is allowed only while no installment has been collected; otherwise the contract is closed through a return/credit-note flow (decision Q5). A cancelled contract cancels its pending installments and reverses its invoice through the existing cancellation path.
7. **Overdue:** an installment is overdue when `dueDate < today` and status is not `PAID`. Overdue is computed at read time, not stored, so no scheduled job is needed. `DEFAULTED` is set manually.
8. **Technician commission:** accrued through the existing `CommissionEntry` with `sourceKey = CONTRACT:<id>` (or `CONTRACT_INSTALLMENT:<id>` when commission follows collections), so it cannot be double-counted and reuses payout and reversal.

## 6. API surface (new module `contracts`)

Routes follow the existing REST conventions and permission model; a new permission resource `contracts` is added to `packages/shared-types`.

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/contracts` | Create a draft or activate directly |
| `GET` | `/contracts`, `/contracts/:id` | List and detail, filterable by status, customer, technician |
| `POST` | `/contracts/:id/activate` | Post the invoice and create installments |
| `POST` | `/contracts/:id/cancel` | Cancel with a reason |
| `GET` | `/contracts/installments/due` | Installments due by date, for collection follow-up |
| `POST` | `/contracts/installments/:id/collect` | Collect a payment (creates the receipt voucher) |

No existing route, DTO, or response shape changes. Web screens (list, create wizard, detail with schedule) and a collection action in the mobile app come in later phases, with Arabic RTL and English LTR, and with explicit empty/unavailable states.

## 7. Open questions (answers change the design)

| # | Question | Impact |
|---|---|---|
| Q1 | How is a **maintenance** contract invoiced? Options: add a non-stock "service" product type, or a dedicated revenue account posted directly. | Schema of `Product` or a new posting path. Blocks `MAINTENANCE` only; `DEVICE_SALE` can proceed. |
| Q2 | Are installments always equal? Any interest or late fee? | Schedule generator and accounting for finance income. This design assumes equal, no interest. |
| Q3 | Commission: fixed amount or percentage, and accrued at signing, per collection, or after the down payment? | `CommissionRule` basis, new basis `CONTRACT` possible. |
| Q4 | Who collects installments: technician, company office, or both? | Which cash box receives the voucher; this design supports both. |
| Q5 | Early cancellation or return after installments were paid: refund, partial refund, or write-off? | Cancellation rules in section 5.6. |
| Q6 | Is the contract schedule changeable after signing (reschedule, extra months)? | Whether installments are immutable. This design assumes immutable plus manual reschedule later. |

## 8. Out of scope (separate designs)

- **Periodic filter-change schedule** (per-stage intervals, customer-service call list, next-day visit assignment).
- **Technician daily dispatch**: customer-service assigns visits to the technician's schedule; the warehouse issues goods to the van; accounting issues the cash custody advance. Much of the van stock and custody-cash reconciliation already exists in `ClosingService`; the new work is the visit assignment and the issue/return documents.
- Product renaming or branding. The project keeps its neutral name until the owner chooses one.

## 9. Verification plan (when implemented)

- Unit tests: schedule generation (sum equals financed amount, rounding remainder on the last installment, end-of-month dates), FIFO allocation, validation rules.
- API e2e against disposable PostgreSQL: activation posts exactly one invoice and one balanced journal entry; idempotent retry creates one contract; collection updates the customer's ledger balance and the installment atomically; cross-organization and cross-branch access is rejected.
- Web/API route audit (`npm run audit:web-api`) stays at zero mismatches.
- CI-equivalent suite from `AGENTS.md`; the status page is updated only after checks actually ran.
