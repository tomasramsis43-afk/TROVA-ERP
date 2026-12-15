# ADR 0002 — Customer contracts and installments (water-filter business)

**Status:** Implemented (2026-12-15), branches `feat/filter-schedule` and `feat/contracts`. Section 10 records where the implementation differs from the proposal below.
**Scope of this ADR:** the contract and installment layer only. Periodic maintenance scheduling, technician daily dispatch, and technician custody settlement are separate follow-up designs (see "Out of scope").

## 0. Decisions recorded from the owner

| Topic | Decision |
|---|---|
| Installment amounts | Generated **equal**; the user can **edit** the schedule after signing (see 5.9). No interest or late fee is modelled. |
| Technician commission | A **percentage** of the contract value, **earned at signing** (Q3). |
| Maintenance contracts | Treated as **sales of filter cartridges delivered over time**. The contract value is **deferred (unearned) revenue** at signing and is recognised as sales revenue visit by visit, as cartridges are actually replaced (Q1, section 5A). |
| Who collects installments | **Both**: the technician in the field (into his custody cash box) or the company office (into the chosen cash box or bank) (Q4). |
| Cancellation after payments | **Every option is offered** and chosen per case, within limits set by the owner (Q5, section 5B). |
| Technician custody | Goods and cash given to a technician are **recorded as custody** (عهدة) against that technician, using the existing custody cash box and van stock. |
| Filter models | Filters come in **5-stage** and **7-stage** models. This drives the periodic maintenance schedule (separate design) and is stored on the contract as `filterStages`. |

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

**Gap found and resolved:** `Product` has no service/non-stock type, and `SalesInvoice` requires a warehouse. Q1 resolves this without a service product: a maintenance contract is invoiced visit by visit for the cartridges actually replaced, from the technician's van warehouse (section 5A).

## 3. Core design decision

**The contract and its installment schedule are a payment plan layered over the existing accounting. They never post journal entries themselves.**

- **Device sale.** Signing the contract creates exactly one `SalesInvoice` (CREDIT) through the existing sales posting path. That invoice posts the receivable, revenue, VAT and stock/COGS exactly as any other credit sale. The down payment is the invoice's `paidAmount`.
- Each installment collection is an ordinary `RECEIPT` voucher against the customer, created through the existing voucher service. The installment row only records *which voucher paid it*.
- Consequently the customer's balance, the aging report, the trial balance, and the audit trail stay correct without a second source of truth, and no accounting invariant is bypassed.

- **Maintenance contract.** Signing posts one balanced entry that records the receivable against **deferred revenue** (a liability), because nothing has been delivered yet. Revenue, stock and cost of goods sold are then posted by the ordinary sales invoice of each completed visit (section 5A). Installments and collections work exactly as for a device sale.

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
  /// 5 or 7 for a filter device (drives the maintenance schedule). Null for a pure service contract.
  filterStages     Int?
  /// MAINTENANCE only: the journal entry that records the receivable against deferred revenue at signing.
  deferralEntryId  String?        @unique
  /// Commission rate (percent) frozen at signing, so later rule changes do not alter a signed contract.
  commissionRate   Decimal?       @db.Decimal(5, 2)
  firstDueDate     DateTime       @db.Date
  salesInvoiceId   String?        @unique
  idempotencyKey   String         @unique
  note             String?
  cancelReason     String?
  cancelledAt      DateTime?
  createdById      String?
  createdAt        DateTime       @default(now())

  installments ContractInstallment[]
  visits       ContractVisit[]
  cancellation ContractCancellation?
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
  /// True once a user changed this installment's amount or due date after generation.
  isAdjusted  Boolean           @default(false)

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

enum VisitStatus { PLANNED DONE MISSED CANCELLED }

/// MAINTENANCE only: one planned maintenance visit and the cartridges it is expected to replace.
model ContractVisit {
  id              String      @id @default(uuid())
  contractId      String
  sequence        Int
  plannedDate     DateTime    @db.Date
  /// Share of the contract value recognised as revenue when this visit is done (section 5A.2).
  allocatedValue  Decimal     @db.Decimal(18, 2)
  status          VisitStatus @default(PLANNED)
  /// The sales invoice issued from the technician's van for the cartridges actually replaced.
  salesInvoiceId  String?     @unique
  representativeId String?
  doneAt          DateTime?

  contract  Contract @relation(fields: [contractId], references: [id])
  items     ContractVisitItem[]
  @@unique([contractId, sequence])
  @@index([plannedDate, status])
}

/// Cartridges (filter stages) planned for a visit.
model ContractVisitItem {
  id        String  @id @default(uuid())
  visitId   String
  productId String
  quantity  Decimal @db.Decimal(18, 3)

  visit ContractVisit @relation(fields: [visitId], references: [id])
  @@index([visitId])
}

enum RefundPolicy     { FULL PARTIAL NONE }
enum CommissionPolicy { REVERSE_FULL REVERSE_PROPORTIONAL KEEP }

/// How a contract was closed early (section 5B). One per contract; never edited after posting.
model ContractCancellation {
  id               String           @id @default(uuid())
  contractId       String           @unique
  refundPolicy     RefundPolicy
  /// Amount withheld from the refund (usage, delivered visits, damage or an admin fee). 0 for FULL.
  deduction        Decimal          @default(0) @db.Decimal(18, 2)
  refundAmount     Decimal          @default(0) @db.Decimal(18, 2)
  deviceReturned   Boolean          @default(false)
  commissionPolicy CommissionPolicy
  /// Unpaid balance written off as bad debt instead of being cancelled (only when the owner allows it).
  writtenOffAmount Decimal          @default(0) @db.Decimal(18, 2)
  reason           String
  approvedById     String?
  createdAt        DateTime         @default(now())

  contract Contract @relation(fields: [contractId], references: [id])
}
```

Notes:
- Devices on a `DEVICE_SALE` contract are the lines of the linked invoice, not duplicated on the contract.
- A `Contract` is never deleted; cancellation is a status with a reason, like invoices and vouchers.

## 5. Behaviour and invariants

1. **Money math** uses the accounting engine's Decimal helpers only, never JS floats.
2. **Schedule generation:** `financedAmount` is split into `months` installments rounded to 2 decimals; the rounding remainder goes to the **last** installment so the installments always sum exactly to `financedAmount`. Due dates step one calendar month from `firstDueDate` (end-of-month clamped). Installments start **equal**; they may be edited later (5.9).
3. **Validation:** `0 <= downPayment <= totalValue`; `months >= 1`; if `downPayment == totalValue` there are no installments and the contract is `COMPLETED` on activation; `originRepresentativeId` is required iff `origin = TECHNICIAN`; the customer and the representative must belong to the caller's organization and branch scope.
4. **Activation** (`DRAFT` to `ACTIVE`) is one database transaction: create the credit sales invoice (down payment as `paidAmount`), create installments, accrue commission. A retried request with the same `idempotencyKey` returns the original contract.
5. **Collecting an installment** creates a `RECEIPT` voucher (reusing the voucher service, so cash-box/custody rules apply; a technician's collection goes to the custody box) and inserts `ContractInstallmentPayment` rows. Installment `paidAmount`/`status` update in the same transaction. Overpayment is applied to the next installments in due-date order (FIFO), consistent with the existing collection allocation preview.
6. **Cancelling a contract:** while nothing has been paid, cancellation simply cancels the pending installments and reverses the invoice (device sale) or the deferral entry (maintenance) through the existing cancellation paths. Once anything has been paid, the contract is closed through the early-termination flow in section 5B.
7. **Overdue:** an installment is overdue when `dueDate < today` and status is not `PAID`. Overdue is computed at read time, not stored, so no scheduled job is needed. `DEFAULTED` is set manually.
8. **Technician commission (earned at signing):** a **percentage** rate, resolved through the existing `CommissionRule` mechanism (most specific rule wins) with a new basis `CONTRACT`, applied to `totalValue`. The rate is frozen on the contract (`commissionRate`). On activation one `CommissionEntry` is recorded with `sourceKey = CONTRACT:<id>`, so it cannot be double-counted and reuses the existing payout and reversal. Accounting: commission expense against commissions payable to the technician, at signing. What happens to it on early termination is chosen in section 5B.
9. **Editing the schedule (allowed):**
   - Only installments that are `PENDING` (nothing collected) can change amount or due date. `PARTIAL` can change only its due date. `PAID` and `CANCELLED` are locked.
   - After any edit, the installments of the contract must still sum **exactly** to `financedAmount`. The API rejects an edit that breaks this, or returns a validation error that asks the user to rebalance the other pending installments. A dedicated "re-spread remaining balance equally" action recomputes the pending installments with the same rounding rule as 5.2.
   - Changing the number of months re-spreads the unpaid remainder; paid installments are never moved or deleted.
   - Every change sets `isAdjusted`, and writes an audit record (who, old and new values, reason). The reason is required.
   - Editing never changes the posted invoice or any journal entry: the schedule is a plan only (section 3).
   - Permission: a separate action `contracts:adjust`, so schedule edits can be restricted from ordinary contract entry.
10. **Who collects (both):**
   - **In the field:** the technician records the collection in the mobile app. The receipt voucher posts to **his custody cash box** (`Representative.financialAccountId`), so the cash is part of his custody until the end-of-day settlement in `ClosingService` hands it to the company.
   - **At the office:** the cashier records it in the web app against the cash box or bank account the customer paid into.
   - Both paths use the same `/collect` route; the receipt stores who collected it (`representativeId` or the office user), and both print the same receipt.

## 5A. Maintenance contracts as deferred revenue (Q1)

In accounting terms the customer pays in advance for cartridges that will be delivered over time. Until a cartridge is actually replaced the company owes a service, so the money is **deferred (unearned) revenue**, a liability, not sales. Revenue is recognised **only when it is earned**, visit by visit.

1. **Visit plan at signing.** The contract stores its planned visits (`ContractVisit`): the number of visits over the contract period and the cartridges (`ContractVisitItem`) each visit replaces, derived from the filter model (5 or 7 stages) and each stage's replacement interval. The intervals per stage are still needed from the owner (section 8).
2. **Allocating the contract value to visits.** The contract value is shared out across the visits **in proportion to the normal selling price of the cartridges planned for each visit** (relative stand-alone selling price). A visit that replaces more or dearer cartridges carries more of the value. Rounding to 2 decimals puts the remainder on the last visit, so the visits always sum exactly to `totalValue`. If no prices exist, the value is split equally per visit.
3. **Signing (activation).** One balanced entry through the existing journal posting service, idempotent by `sourceKey = CONTRACT_DEFERRAL:<id>`:
   - Debit **Customer receivable** `totalValue`
   - Credit **Deferred maintenance revenue** (liability) `totalValue`
   The down payment and every installment are ordinary receipt vouchers against the customer, exactly as in 5.5.
4. **Each completed visit.** The technician confirms the visit in the field app with the cartridges actually replaced. This creates one ordinary `SalesInvoice` from the **technician's van warehouse** at the visit's `allocatedValue`, so stock, cost of goods sold and VAT use the existing sales posting:
   - the invoice posts: Debit Customer, Credit **Sales revenue**; and Debit **Cost of goods sold**, Credit **Inventory (van)**;
   - in the same transaction a settlement entry (`sourceKey = CONTRACT_VISIT:<visitId>`) posts: Debit **Deferred maintenance revenue**, Credit **Customer**, for the same amount.
   The net effect is Deferred revenue → Sales revenue, and the customer's balance stays equal to what he still owes under the contract. The cartridges leave the technician's van stock, which is his custody.
5. **Missed visits** stay `MISSED`; their value remains deferred until the visit is done later or the contract ends (5B).
6. **Reports:** the balance of Deferred maintenance revenue equals the value of visits not yet delivered on all active contracts; a contract report shows, per contract, value delivered, value still deferred, amount paid and amount still owed.
7. **VAT:** charged on each visit invoice when VAT is enabled, i.e. when the cartridges are delivered; the deferral entry at signing carries no VAT.

## 5B. Early termination after payments (Q5): all options

When a customer cancels or returns the device after paying something, the user chooses the outcome **per case** in a termination screen. The screen shows the numbers before anything is posted: paid so far, value delivered (device or completed visits), unpaid balance, commission already earned. The owner can restrict which options are allowed and set the default in settings; executing a termination needs a separate permission `contracts:terminate` and a reason.

**A. Money already paid by the customer**

| Option | What happens | Accounting |
|---|---|---|
| **Full refund** | Everything paid is given back. | Payment voucher to the customer for the full paid amount. |
| **Partial refund** | Paid amount minus a deduction (value of the visits already delivered, use of the device, damage, or an admin fee). The deduction is calculated as a suggestion and can be edited. | Payment voucher for the refund; the deduction stays as revenue (other income or the delivered sales already posted). |
| **No refund** | The company keeps what was paid. | No payment voucher; the kept amount is recognised as revenue (maintenance: deferred revenue → revenue; device: kept against the sale). |

**B. The device (device-sale contracts)**

| Option | What happens | Accounting |
|---|---|---|
| **Device returned** | The device comes back into a chosen warehouse (or a "returns/inspection" warehouse). | Existing sales-return path: reverses revenue and cost for the returned items, stock back in. |
| **Device kept by the customer** | The sale stands. | No return; only the money options above and the unpaid balance options below apply. |

**C. The unpaid balance (installments not yet paid)**

| Option | What happens | Accounting |
|---|---|---|
| **Cancel it** | Pending installments are cancelled; the customer owes nothing more. | Credit note against the customer for the unpaid amount (device), or reversal of the remaining deferral (maintenance). |
| **Keep it as a debt** | Cancellation is refused for the unpaid part; installments stay due and the contract becomes `DEFAULTED` if he stops paying. | Nothing posted; the receivable stays. |
| **Write it off as bad debt** | The amount is considered uncollectible. | Debit **Bad debt expense**, Credit **Customer**; recorded in `writtenOffAmount`. Needs the separate approval permission. |

**D. The technician's commission (earned at signing)**

| Option | Accounting |
|---|---|
| **Reverse in full** | Reverses the `CommissionEntry` (if already paid out, it is deducted from his next payout). |
| **Reverse in proportion** to the value that was not kept by the company. | Partial reversal entry with `sourceKey = CONTRACT_COMMISSION_REVERSAL:<id>`. |
| **Keep** | Nothing posted. |

Rules: every termination is one database transaction and writes one `ContractCancellation` record, which is never edited afterwards; all amounts are checked so that refund + kept amount = paid amount, and cancelled + kept-as-debt + written-off = unpaid balance. The contract becomes `CANCELLED`, and the audit log records who approved it.

## 6. API surface (new module `contracts`)

Routes follow the existing REST conventions and permission model; a new permission resource `contracts` is added to `packages/shared-types`.

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/contracts` | Create a draft or activate directly |
| `GET` | `/contracts`, `/contracts/:id` | List and detail, filterable by status, customer, technician |
| `POST` | `/contracts/:id/activate` | Post the invoice and create installments |
| `POST` | `/contracts/:id/cancel` | Cancel with a reason, while nothing has been paid |
| `POST` | `/contracts/:id/terminate/preview` | Show the numbers of an early termination for the chosen options, without posting |
| `POST` | `/contracts/:id/terminate` | Post an early termination (options of section 5B) |
| `GET` | `/contracts/visits/due` | Maintenance visits due by date, for customer service and technicians |
| `POST` | `/contracts/visits/:id/complete` | Confirm a visit with the cartridges replaced (creates the visit invoice and the deferral settlement) |
| `GET` | `/contracts/installments/due` | Installments due by date, for collection follow-up |
| `POST` | `/contracts/installments/:id/collect` | Collect a payment (creates the receipt voucher) |
| `PATCH` | `/contracts/installments/:id` | Edit amount or due date of an unpaid installment (reason required) |
| `POST` | `/contracts/:id/installments/respread` | Re-spread the unpaid balance equally, optionally with a new month count |

No existing route, DTO, or response shape changes. Web screens (list, create wizard, detail with schedule) and a collection action in the mobile app come in later phases, with Arabic RTL and English LTR, and with explicit empty/unavailable states.

## 7. Questions and answers

| # | Question | Answer |
|---|---|---|
| Q1 | How is a **maintenance** contract invoiced? | **Answered:** cartridges are sales; the contract value is deferred revenue at signing and recognised per visit as cartridges are replaced (section 5A). |
| Q2 | Equal installments? | **Answered:** equal and editable. No interest or late fees. |
| Q3 | When is the commission earned? | **Answered:** at signing, on the contract value (5.8). |
| Q4 | Who collects installments? | **Answered:** both, the technician in the field (custody cash box) and the office (5.10). |
| Q5 | Early cancellation or return after payments? | **Answered:** all options are offered and chosen per case, within limits set by the owner (section 5B). |
| Q6 | Changeable after signing? | **Answered:** yes, installments are editable (5.9). |

Still needed from the owner before the maintenance part is built: the **replacement interval of each stage** for the 5-stage and 7-stage models, and the **default and allowed termination options** (section 5B).

## 8. Out of scope (separate designs)

- **Periodic filter-change schedule** for **5-stage and 7-stage** filters (per-stage change intervals, customer-service call list, next-day visit assignment). Still needed from the owner: the replacement interval of each stage, for both models.
- **Technician daily dispatch**: customer-service assigns visits to the technician's schedule; the warehouse issues goods to the van; accounting issues the cash custody advance. Custody is recorded against the technician (decided): cash through the existing custody cash box, goods through van stock. Much of the reconciliation already exists in `ClosingService`; the new work is the visit assignment and the issue/return documents.

## 9. Verification plan (when implemented)

- Unit tests: visit value allocation (relative selling price, sum equals contract value, remainder on the last visit), termination arithmetic (refund + kept = paid; cancelled + debt + written off = unpaid; proportional commission reversal).
- API e2e: a maintenance contract posts the deferral at signing and moves exactly the visit's value from deferred revenue to sales revenue when a visit is completed, with van stock reduced; every termination option posts balanced entries and leaves the customer's balance correct.
- Unit tests: schedule generation (sum equals financed amount, rounding remainder on the last installment, end-of-month dates), FIFO allocation, validation rules, schedule edits (sum invariant, locked paid installments, re-spread remainder, required reason).
- API e2e against disposable PostgreSQL: activation posts exactly one invoice and one balanced journal entry; idempotent retry creates one contract; collection updates the customer's ledger balance and the installment atomically; cross-organization and cross-branch access is rejected.
- Web/API route audit (`npm run audit:web-api`) stays at zero mismatches.
- CI-equivalent suite from `AGENTS.md`; the status page is updated only after checks actually ran.

## 10. As implemented (2026-12-15)

- **Migrations:** `0048_filter_schedule` (filter models, stages, installed filters, cartridge changes) and `0049_contracts` (contracts, installments, installment payments, maintenance visits, terminations). There is no `DRAFT` status: a contract is created `ACTIVE` in one step. Visits have no `MISSED` status; an unvisited planned visit simply shows as overdue.
- **Stage intervals are set by the owner.** Each filter model has its own stages, and every stage has its own change interval in months (1–120), edited on the Filters page. New organizations start with a 5-stage and a 7-stage model (3, 6, 6, 24, 12 months; stages 6 and 7: 12 months). A changed interval applies to every installed filter of that model.
- **Device sale:** the contract first creates an ordinary credit sales invoice (stock, revenue, cost of goods, receivable), with the down payment as its paid amount, then the contract and its equal installments (the remainder is on the last one). Both steps are idempotent by the contract's key, so a retry after a failure in between finishes the contract without selling twice. The invoice carries no representative, so the daily commission accrual does not pay the technician a second time.
- **Maintenance contract:** Dr receivables / Cr deferred maintenance revenue (account `28`) at signing. Visits are planned from the filter's stage due dates over the contract, merged by calendar month; overdue stages go into the first visit. The contract value is shared between visits by the stages' product retail prices, or by stage count when no prices are set. Completing a visit posts Dr deferred revenue / Cr sales for that visit's share and records the cartridge changes on the filter. Cartridge stock is not moved by the visit (see Known limitations).
- **Commission:** a percentage of the contract value, accrued at signing (Dr commission expense / Cr accrued liabilities) as a `CommissionEntry` that the existing payout pays. The default rate is the setting `contracts.commissionPercent` (0 when unset); the contract form can override it.
- **Collection:** FIFO over open installments, into an office cash box or bank, or into the technician's custody box. Overpayment is refused.
- **Schedule changes:** change one installment's date or amount (the difference is spread over the later unpaid installments, so the total never changes), or reschedule everything left over a new number of months. A reason is required and audited.
- **Early termination: the usual options are the defaults of the screen.**
  - Device returned: refund what was paid minus a deduction, cancel the unpaid installments, reverse the commission in proportion to what the company does not keep. The device comes back through an ordinary sales return.
  - Device kept by the customer: no refund, the unpaid balance stays owed (contract `DEFAULTED`), commission kept.
  - Maintenance: refund what was paid minus the visits already delivered and the fee, cancel the unpaid balance, reverse the commission in proportion.
  - Suggested deduction = delivered value + fee, capped at what was paid. The fee is the setting `contracts.terminationFeePercent` (default 10 % of the contract value). Every option can be changed per case. Writing off as bad debt (account `63`) needs `contracts:approve`.
- **Permissions:** resource `contracts` plus `contracts:collect`, `contracts:adjust`, `contracts:terminate`. Accountant: view, collect, adjust. Sales manager: everything. Customer service: view, update (complete visits). Representative: view, collect and update (complete the visits they do).
- **Technician scope:** a representative sees and acts on the contracts they brought in and the contracts of the customers they serve: assigned to them, on their route, or on the plan the office sent them for today. Their collections always go into their own custody, and the visits they confirm are always recorded as theirs.
- **Field app:** the sync snapshot carries the open contracts of the technician's customers, and two offline operations, `CONTRACT_COLLECTION` and `CONTRACT_VISIT`, go through the same contract service as the web.
- **Web:** page `/contracts` (contracts, installments due, maintenance visits due), contract detail with collection, schedule changes, visit completion and termination with a live preview, and a Contracts tab on the customer file.
