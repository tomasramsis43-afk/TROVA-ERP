# egypt-localization

**Domain:** Egyptian pound, Arabic, RTL, local date formats, timezone and Egyptian business localization.

## When to use

Use this skill when verifying or implementing Egyptian-specific behavior: EGP currency, Arabic language, RTL layouts, Hijri/Gregorian date handling, Egypt timezone, VAT, Egyptian payroll/social insurance, or e-invoicing (ETA).

## Actual localization facts (from code)

- **Currency:** `DEFAULT_CURRENCY=EGP` in `.env.example`. `Currency` model with `code @id` ("EGP"), `symbol`, `decimals @default(2)`. All money fields `@db.Decimal(18, 2)` or `@db.Decimal(18, 4)`.
- **Language:** `DEFAULT_LOCALE=ar`. User `locale @default("ar")`.
- **RTL:** `apps/web/app/layout.tsx` uses `<html lang="ar" dir="rtl">`.
- **VAT:** `VAT_ENABLED=false`, `VAT_RATE=0.14` (14% Egyptian VAT). `JournalLine`/invoice `vatTotal` fields.
- **Date formats:** `DateTime @db.Date` used for invoice dates, period dates, attendance dates — stored as date-only.
- **Timezone:** not explicitly set; Prisma/PostgreSQL use server timezone. Consider `TZ` for Egypt (UTC+2).
- **Egyptian payroll:** migrations `0017_payroll_egyptian_deductions`, `0039_payroll_run_per_org`, `0040_employee_insurance_profile` — social insurance wage limits, end-of-service gratuity.
- **ETA e-invoicing:** `ETA_ENV=sandbox`, `ETA_CLIENT_ID/SECRET`, `ETA_CERT_PFX_BASE64`, `ETA_ISSUER_TIN`, `ETA_BRANCH_ID`, `ETA_ACTIVITY_CODE` in `.env.example`. `SalesInvoice`/`PurchaseInvoice` have `etaUuid`, `etaStatus`, `etaSubmittedAt`, `etaResponse`.
- **Arabic reshaping:** dependencies `arabic-persian-reshaper`, `bidi-js` with type declarations in `apps/api/src/types/`.

## Localization rules

1. **Money always EGP by default** with 2 decimals; never mix currencies without explicit exchange rate.
2. **Arabic is the default UI language** (`lang="ar"`, `dir="rtl"`).
3. **VAT rate 14%** when enabled (`VAT_ENABLED=true`).
4. **Egyptian payroll rules** apply: social insurance brackets, end-of-service from hire to termination date.
5. **Date fields stored as date-only** (`@db.Date`) — no timezone ambiguity for business dates.

## Acceptance criteria

- [ ] Default currency is EGP; all monetary fields use `Decimal`.
- [ ] UI is Arabic RTL (`lang="ar" dir="rtl"`).
- [ ] VAT rate 14% configurable and applied when enabled.
- [ ] Egyptian payroll (social insurance, end-of-service) implemented and tested.
- [ ] ETA e-invoicing fields present on invoices (optional integration).
- [ ] Arabic reshaping/bidi used where Arabic text is rendered in PDF/images.
- [ ] `npm run typecheck` and relevant tests pass.

## Testing requirements

- [ ] Run HR/payroll tests (`hr.e2e.spec.ts`, `payroll-calc.spec.ts`) for Egyptian deduction accuracy.
- [ ] Run accounting tests for VAT calculations.
- [ ] Verify RTL rendering on key pages.

## Related skills

- `accounting-finance` — VAT, currency, journal amounts.
- `hr-management` — Egyptian payroll, social insurance.
- `frontend-ui` — Arabic RTL.
- `erp-architecture` — where localization fits system-wide.