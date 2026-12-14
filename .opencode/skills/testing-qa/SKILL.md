# testing-qa

**Domain:** Unit, integration, E2E, regression and automated testing.

## When to use

Use this skill when writing, running, or fixing tests for the ERP system. It covers the test strategy, how to run tests, and how to interpret results.

## Actual test setup (from code)

- **API tests:** `apps/api/` — Jest + ts-jest, `testEnvironment: node`, `testRegex: .*\.spec\.ts$`, roots `src` and `test`. Run with `npm run test` (jest --runInBand).
  - Unit specs co-located with source: `*.spec.ts` next to services/guards/filters/utils.
  - E2E specs in `apps/api/test/` — 35+ files covering accounting, inventory, treasury, HR, sales, purchases, security, performance, tenant isolation, IDOR, etc.
- **Package tests:** `packages/accounting-engine/` — Jest with `--passWithNoTests`. `packages/shared-types/` — no tests configured.
- **Web tests:** `apps/web/` — Jest + ts-jest. Run `npm test`.
- **Mobile tests:** `apps/mobile/` — Jest config present (`jest.config.js`).

## Key E2E test files (from code)

`accounting.e2e.spec.ts`, `batches.e2e.spec.ts`, `branches.e2e.spec.ts`, `cashbox-closing.e2e.spec.ts`, `db-integrity.spec.ts`, `discount-threshold.e2e.spec.ts`, `full-cycle.e2e.spec.ts`, `goods-documents.e2e.spec.ts`, `hr-dashboard.e2e.spec.ts`, `hr.e2e.spec.ts`, `idor-sweep.e2e.spec.ts`, `inventory.e2e.spec.ts`, `ledger-integrity.e2e.spec.ts`, `login-lockout.e2e.spec.ts`, `negative-stock.e2e.spec.ts`, `opening-balances.e2e.spec.ts`, `performance.e2e.spec.ts`, `product-levels.e2e.spec.ts`, `purchase-orders.e2e.spec.ts`, `recurring-journals.e2e.spec.ts`, `rep-scope.e2e.spec.ts`, `reports.e2e.spec.ts`, `representatives.e2e.spec.ts`, `route-visits.e2e.spec.ts`, `sales-orders.e2e.spec.ts`, `sales-purchases.e2e.spec.ts`, `security.e2e.spec.ts`, `stock-counts.e2e.spec.ts`, `stress-coverage.e2e.spec.ts`, `sync.e2e.spec.ts`, `tenant-isolation.e2e.spec.ts`, `treasury.e2e.spec.ts`, `valuation-method.e2e.spec.ts`, `year-end.e2e.spec.ts`.

## Testing rules

- **Never disable failing tests** to get a green result.
- **Never remove assertions** to make tests pass.
- **Never ignore errors** or fabricate test outputs.
- Fix failures caused by your changes; classify pre-existing unrelated failures separately.
- Run tests after every meaningful change.

## Test execution commands

- Root: `npm test` (runs all workspace tests).
- API only: `cd apps/api && npm test` (or `npm run test --workspace @erp/api`).
- Typecheck: `npm run typecheck` (root) or per-workspace.
- Lint: `npm run lint` (root) — currently maps to typecheck.

## Acceptance criteria

- [ ] `npm run typecheck` passes in root and all workspaces.
- [ ] `npm run lint` passes in root and all workspaces.
- [ ] All unit specs pass (`*.spec.ts` co-located).
- [ ] All E2E specs pass or pre-existing failures are classified and documented.
- [ ] New functionality has corresponding test coverage.
- [ ] Database integrity tests (`db-integrity`, `ledger-integrity`) pass.
- [ ] Security tests (`security`, `idor-sweep`, `login-lockout`, `tenant-isolation`) pass.

## Testing requirements

- [ ] Run the full API test suite before committing any batch.
- [ ] Run web `npm test` and `npm run build` for frontend changes.
- [ ] Run mobile tests for mobile changes.
- [ ] Document which tests passed/failed in `docs/ERP-TEST-RESULTS.md`.

## Related skills

- All domain skills — each has a "Testing requirements" section.
- `performance-audit` — performance and load tests.
- `rbac-security` — security test specs.
- `postgres-prisma` — database integrity tests.