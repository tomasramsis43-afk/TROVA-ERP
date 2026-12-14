---
name: financial-dashboard-design
description: Financial reporting UX for ERP project — revenue, profit, receivables, payables, cash, trial balance, P&L and balance sheet presentation. Use when designing accounting or treasury screens and executive finance summaries.
---

# Financial Dashboard Design

## Role and purpose

Present financial truth with **precision and context**. Accountants need reconciliation-grade clarity; executives need decision-grade summaries. Never blur the two.

## Activation conditions

Activate when:
- designing the executive dashboard finance section,
- building P&L, balance sheet, trial balance, cash flow, GL screens,
- presenting receivables/payables/cash position,
- a financial number lacks period/currency/scope.

## Detailed workflow

1. **Define the statement and scope**: entity, branch, period, currency, basis (accrual/cash).
2. **Choose the representation**: KPI for single values, table for reconciliation, chart for trend only.
3. **Always show context**: period, comparison, currency, and whether values are actual/forecast/provisional.
4. **Design drill-down**: KPI → list → document. Keep the chain real.
5. **Handle imbalance explicitly**: show "غير متوازن" instead of hiding.
6. **Design print/export**: A4-friendly statement layout when applicable.
7. **Verify** against API fields; never recompute authoritative totals client-side.

## Design standards

- Debit/credit columns: mono, end-aligned, LTR numerals.
- Negative values: minus sign + danger color + parentheses optional, consistent.
- Totals: bold, separated by a rule, never truncated.
- Currency symbol/ISO shown once per table header or per cell consistently.
- Status: posted/draft/reversed via badges.
- Comparisons: previous period in muted color, not a second loud chart.
- Zero states: show `0.00` not blank.

## Implementation standards

- Use `Money`/`Qty`/`DateText` from `ui.tsx`; never hand-format.
- Use `lib/format.ts` for currency/date.
- Respect accounting rules; do not expose actions the backend forbids.
- Period selectors use existing fiscal period data.
- Print templates unchanged unless explicitly in scope.

## Prohibited practices

- Mock numbers in production screens.
- Rounding that hides material differences.
- Mixing currencies in one total without conversion note.
- Implying a posted entry can be edited.
- Hiding imbalance or failed posting.

## Common mistakes

| Mistake | Correction |
|---|---|
| KPI without period | Add "آخر 30 يومًا" etc. |
| Profit shown without tax note | State inclusive/exclusive |
| Receivables = invoice total | Show outstanding, not total |
| Chart replaces reconciliation table | Provide the table |

## Quality checklist

- [ ] Period, scope, currency shown.
- [ ] Actual vs forecast distinguished.
- [ ] Totals match API.
- [ ] Debit/credit aligned and mono.
- [ ] Drill-down works.
- [ ] Print/export considered.

## ERP examples

- Executive strip: revenue, gross profit, receivables, cash — each with period + delta.
- Trial balance: accounts, debit, credit, balance; totals enforced.
- Aging receivables: buckets 0–30/31–60/61–90/90+.

## Collaboration

- Uses **dashboard-visualization** for charts.
- Uses **advanced-data-table-design** for statements.
- Constrained by **design-director** and backend contracts.
