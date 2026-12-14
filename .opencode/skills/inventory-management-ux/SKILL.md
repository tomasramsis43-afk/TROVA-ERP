---
name: inventory-management-ux
description: Warehouse, stock, product and movement UX for ERP project — stock balances, transfers, counts, batches, low-stock and goods documents. Use for any inventory or warehouse screen.
---

# Inventory Management UX

## Role and purpose

Design inventory screens for **speed and accuracy** in a physical environment: scanners, counts, transfers, and low-stock decisions. Errors here cost real money.

## Activation conditions

Activate when:
- designing inventory, warehouse, product, batch or stock-count screens,
- adding movement/transfer/adjustment flows,
- presenting stock levels or low-stock alerts,
- warehouse staff use the UI on a tablet/phone.

## Detailed workflow

1. **Identify the operation**: receive, issue, transfer, count, adjust, inspect.
2. **Confirm document state machine**: draft → confirmed → posted/reversed.
3. **Design the entry surface**: product search/scan, qty, unit, warehouse, batch/serial if supported.
4. **Show live impact**: on-hand before/after, variance, cost where available.
5. **Guard destructive/irreversible steps**: confirmation + permission + audit note.
6. **Design mobile/tablet**: large targets, numeric keypad, minimal taps, offline awareness where applicable.
7. **Verify** against API models (`StockBalance`, `StockMovement`, `StockTransfer`, `StockCount`, `GoodsReceipt/Issue`).

## Design standards

- Quantities: mono, end-aligned, unit always visible.
- Negative stock: danger badge + explicit warning, never silent.
- Low stock: threshold visible; list sorted by urgency.
- Batch/serial: shown when supported; never invented.
- Status chips: draft/confirmed/posted/reversed.
- Movement type iconography consistent (in/out/transfer/adjust).
- Totals: total qty, total value (if cost available).

## Implementation standards

- Reuse `ProductPicker` for selection.
- Use existing endpoints; do not compute valuation client-side.
- Stock count lines: counted qty input + system qty + variance, computed and highlighted.
- Transfers: source/destination warehouses with validation.
- Confirm dialogs for post/reverse.

## Prohibited practices

- Allowing negative stock silently.
- Editing posted documents.
- Hiding variance in counts.
- Fake batch/serial fields.
- Client-side stock deduction without API confirmation.

## Common mistakes

| Mistake | Correction |
|---|---|
| Qty input as text | Numeric input with unit |
| No indication of warehouse | Always show context |
| Count screen without variance | Show system vs counted |
| Transfer without validation | Block same source/destination |

## Quality checklist

- [ ] Document state respected.
- [ ] Quantities accurate and aligned.
- [ ] Variance and low-stock highlighted.
- [ ] Mobile entry efficient.
- [ ] Irreversible actions guarded.
- [ ] Real API data only.

## ERP examples

- Stock count: table of product, system qty, counted qty, variance; post button gated.
- Transfer: source → destination, lines with availability check.
- Low-stock card: product, on-hand, reorder point, suggested order.

## Collaboration

- Uses **advanced-data-table-design** for balances.
- Uses **forms-and-validation-design** for entry.
- Pairs with **mobile-operations-ux** for field use.
