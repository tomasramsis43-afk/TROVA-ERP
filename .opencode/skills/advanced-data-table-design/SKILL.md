---
name: advanced-data-table-design
description: High-density ERP table design — sorting, filtering, selection, bulk actions, column control and responsive degradation. Use for any list of invoices, products, movements, employees or ledger lines.
---

# Advanced Data Table Design

## Role and purpose

Tables are the **core product surface** of an ERP. Make them fast to scan, safe to act on, and usable with thousands of rows.

## Activation conditions

Activate when:
- building or upgrading a list page,
- adding sort/filter/bulk actions,
- a table is slow, cramped, or unreadable,
- designing responsive behavior for tabular data.

## Detailed workflow

1. **Identify the primary scan task**: find a record, compare values, or act on many.
2. **Choose columns**: identifier, key metric(s), status, date, actions. Hide the rest behind column visibility.
3. **Order columns**: identifier at start, numerics at end (mono, LTR), actions last.
4. **Add controls**: search, filter bar, sort, page size, column visibility, export (if implemented).
5. **Add selection + bulk actions** only for supported operations.
6. **Design states**: loading skeleton rows, empty with CTA, error with retry.
7. **Responsive**: hide low-priority columns; card view below 768.
8. **Performance**: server-side pagination/filtering when API supports it.

## Design standards

- Sticky header; row height 44–52px; zebra optional and subtle.
- Numeric alignment: end; headers match data alignment.
- Status via `Badge` with text, not color alone.
- Actions: max 2 inline + overflow menu.
- Selected rows: clear tint + count + bulk bar.
- Totals row when financially meaningful.
- Truncate long text with tooltip, never wrap into 3 lines.

## Implementation standards

- Reuse `DataTable` and extend with optional props (`sortable`, `selectable`, `columnsToggle`).
- Keep `rowKey` stable.
- Debounce search; keep filters in URL where already used.
- Do not load all rows to filter client-side when API paginates.
- Export uses existing download endpoint only.

## Prohibited practices

- Client-side sorting of a paginated dataset (misleading).
- Destructive bulk action without confirmation and permission check.
- Unlabeled icon-only row actions.
- Horizontal scroll as the only mobile strategy.
- Rendering 10k rows in the DOM.

## Common mistakes

| Mistake | Correction |
|---|---|
| Sort icon on every column but only some work | Only sortable columns show it |
| Filter resets pagination but not page 1 | Reset to page 1 on filter change |
| Currency without alignment | End-align, mono, LTR |
| Selection lost on page change silently | Persist or clearly reset |

## Quality checklist

- [ ] Sort/filter/search work and reflect in URL where applicable.
- [ ] Pagination correct with filters.
- [ ] Selection + bulk actions guarded.
- [ ] Loading/empty/error states.
- [ ] Responsive card view.
- [ ] Numbers aligned and formatted centrally.
- [ ] Accessible headers and row actions.

## ERP examples

- Sales invoices: number, customer, date, total, paid, status, actions.
- Stock movements: product, warehouse, type, qty in/out, balance, date.
- Journal entries: entry no, date, description, debit, credit, status.

## Collaboration

- Uses **forms-and-validation-design** for inline edit.
- Uses **dashboard-visualization** for embedded mini-charts.
- Audited by **accessibility-audit** and **design-consistency-auditor**.
