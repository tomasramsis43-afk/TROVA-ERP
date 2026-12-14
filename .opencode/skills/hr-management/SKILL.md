# hr-management

**Domain:** Employees, departments, contracts, attendance, leave, payroll, deductions and employee records.

## When to use

Use this skill when creating or modifying HR functionality: employee records, departments, job positions, contracts, attendance, leave management, payroll, advances, bonuses, deductions, employee evaluations, or HR reports.

## Actual implementation (from code)

- **Module:** `apps/api/src/modules/hr/` — `hr.controller.ts`, `hr.module.ts`, `employees.service.ts`, `attendance.service.ts`, `leave.service.ts`, `advances.service.ts`, `payroll.service.ts`, `payroll-calc.ts`, `hr-dashboard.service.ts`, `dto/hr.dto.ts`.
- **Schema models:** `Employee`, `Attendance`, `LeaveRequest`, `EmployeeAdvance`, `PayrollRun`, `PayrollLine`. `Branch` has `employees`, `payrollRuns`.
- **Employee fields:** `code @unique`, `nameAr`, `nameEn`, `jobTitle`, `phone`, `hireDate`, `terminationDate`, `baseSalary`, `allowance`, `isSociallyInsured`, `insurableWage`, `socialInsuranceExemptionReason`, `isActive`, `userId @unique`, `branchId`.
- **Attendance:** `AttendanceStatus` PRESENT/LATE/ABSENT/ON_LEAVE; `checkIn`/`checkOut`; `@@unique([employeeId, date])`.
- **Leave:** `LeaveType` ANNUAL/SICK/UNPAID; `LeaveStatus` PENDING/APPROVED/REJECTED/CANCELLED.
- **Advance:** `AdvanceStatus` OPEN/SETTLED; `amount`, `repaid`, `monthlyDeduction`, `advanceDate`, `voucherId @unique`, `idempotencyKey @unique`.
- **Payroll run:** `PayrollStatus` POSTED/PAID; `period` ("YYYY-MM"); `@@unique([organizationId, period])`; one run per org per month; `totalGross`, `totalDeductions`, `totalNet`, `totalEmployerSocialInsurance`.
- **Payroll line:** `baseSalary`, `allowance`, `absentDays`, `absenceDeduction`, `advanceDeduction`, `socialInsurance`, `employerSocialInsurance`, `insurableWage`, `incomeTax`, `netPay`; `@@unique([runId, employeeId])`.
- **Egyptian payroll:** migrations `0017_payroll_egyptian_deductions`, `0039_payroll_run_per_org`, `0040_employee_insurance_profile` — social insurance wage limits, end-of-service.

## HR rules

1. **One payroll run per organization per month** (`@@unique([organizationId, period])`). Atomic and idempotent processing (migrations `0039`, `0040`).
2. **Payroll lines unique per run + employee** (`@@unique([runId, employeeId])`).
3. **Advance → voucher integration:** `EmployeeAdvance.voucherId @unique` links to a treasury voucher.
4. **Attendance uniqueness:** one record per employee per date (`@@unique([employeeId, date])`).
5. **Branch scope:** employees and payroll runs belong to a branch; payroll is org-scoped.
6. **End-of-service:** gratuity calculated from `hireDate` to `terminationDate` (atomic, migration `0040`).

## Acceptance criteria

- [ ] One payroll run per organization per month; atomic and idempotent.
- [ ] Payroll calculations: gross − deductions = net; social insurance and income tax applied.
- [ ] Advance creates a treasury voucher (`voucherId`) with idempotency key.
- [ ] Attendance one record per employee per date.
- [ ] Leave requests have status workflow PENDING → APPROVED/REJECTED/CANCELLED.
- [ ] Employee termination date used for end-of-service calculation.
- [ ] Branch and organization scoping enforced on all HR reads/writes.
- [ ] `npm run typecheck` and HR tests pass.

## Testing requirements

- [ ] Run `apps/api/test/hr.e2e.spec.ts`, `apps/api/test/hr-dashboard.e2e.spec.ts`.
- [ ] Run `apps/api/src/modules/hr/payroll-calc.spec.ts` (payroll calculation accuracy).
- [ ] Verify payroll run uniqueness per org/month.
- [ ] Verify payroll atomicity (no partial postings on failure).

## Related skills

- `accounting-finance` — payroll runs post to journal entries.
- `treasury-banking` — advances create vouchers; payroll may create payment voucher.
- `postgres-prisma` — Decimal salary/tax columns, unique constraints on payroll run/line.
- `rbac-security` — `employee.userId` links to auth user; branch scoping.
- `egypt-localization` — Egyptian social insurance brackets, payroll rules.
- `testing-qa` — HR and payroll tests.