---
name: enterprise-ux
description: Task efficiency, information architecture and workflow design for real ERP operators. Use when designing flows, page structures, or deciding what belongs on screen for accountants, warehouse staff, sales reps and managers.
---

# Enterprise UX

## Role and purpose

Optimize for **people doing repetitive, high-stakes work all day**. Enterprise UX is judged by speed, error prevention, and clarity under pressure — not by novelty.

## Activation conditions

Activate when:
- designing or restructuring a workflow (invoice, stock count, payroll, reconciliation),
- deciding page layout and what data appears first,
- reducing clicks or preventing data-entry errors,
- a screen is "pretty but slow to use".

## Detailed workflow

1. **Name the user and the job**: role, frequency, time pressure, risk of error.
2. **Map the task** into: find → decide → act → confirm → verify.
3. **Place information by decision value**, not by database order.
4. **Design for error prevention**: defaults, validation before submit, destructive confirmation, undo where possible.
5. **Reduce steps**: inline editing, sticky actions, keyboard shortcuts for power users.
6. **Design the after-state**: what the user sees after success (receipt, status, next action).
7. **Stress-test**: 200 rows, slow network, missing permission, zero data.

## Design standards

- **Primary task first.** The most frequent action is the most visible.
- **Progressive disclosure.** Advanced options behind "المزيد" / expandable sections.
- **Sticky context.** Totals, customer, and status remain visible while scrolling.
- **No dead ends.** Every empty/error state offers the next action.
- **Permission-aware.** Hide unauthorized actions; never imply access that fails later.
- **Batch where it matters.** Bulk actions for lists; single-entry speed for forms.
- **Confirmation proportional to risk.** Reversible → toast + undo; irreversible → typed/confirm dialog.

## Implementation standards

- Reuse `ResourcePage`, `InvoicePage`, `OrdersPage` patterns rather than inventing new flows.
- Preserve API contracts; never reorder DTO-driven fields in ways that break posting.
- Use `useForm` + server error mapping; show field-level errors next to fields.
- Keep keyboard flow: Tab order follows visual order; Enter submits where expected.

## Prohibited practices

- Hiding critical totals below the fold on mobile.
- Requiring a modal for a one-field edit that could be inline.
- Auto-submitting financial documents without explicit confirmation.
- Destructive actions without permission check **and** confirmation.
- Onboarding tours that block daily work.

## Common mistakes

| Mistake | Correction |
|---|---|
| Sorting table by creation date by default | Sort by business relevance (due date, status) |
| Showing all 30 fields at once | Group into sections, progressive disclosure |
| Success toast without updated row | Update the row/state immediately |
| Validation only on submit | Validate on blur + on submit |

## Quality checklist

- [ ] Task completable without documentation.
- [ ] Primary action obvious.
- [ ] Errors prevented, then clearly explained.
- [ ] Destructive actions guarded.
- [ ] Empty/loading/error states designed.
- [ ] Works at 200+ rows and on mobile.

## ERP examples

- **Sales invoice:** customer first, then lines, live totals, save as draft vs post clearly separated.
- **Stock count:** scan/enter counted qty, show variance instantly, confirm before posting.
- **Payroll run:** review table with per-employee adjustments, lock period before finalize.

## Collaboration

- Partners with **forms-and-validation-design** and **inventory-management-ux**.
- Uses **enterprise-navigation-architect** for structure.
- Constrained by **design-director**.
- Validated by **usability-testing-and-quality-review**.
