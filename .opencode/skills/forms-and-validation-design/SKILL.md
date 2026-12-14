---
name: forms-and-validation-design
description: Form layout, input design and validation UX for ERP project. Use when building data-entry screens, multi-field forms, wizards, or fixing validation and error-message problems.
---

# Forms & Validation Design

## Role and purpose

Forms are where ERP users spend their day. Make them **fast, forgiving, and explicit** — prevent errors before they happen and explain them clearly when they do.

## Activation conditions

Activate when:
- building/refactoring a form or wizard,
- adding validation,
- a form has confusing errors or lost data,
- designing number/currency/date entry.

## Detailed workflow

1. **Group fields** into logical sections (identity, details, amounts, notes).
2. **Order by the user's mental model**, not DB order.
3. **Choose the right control**: text, number, currency, date, select, multi-select, switch.
4. **Define validation**: required, format, range, cross-field; client + server.
5. **Design error display**: inline under field, `aria-invalid`, `aria-describedby`, summary for long forms.
6. **Design the submit flow**: disabled until valid or validate-on-submit with focus to first error; loading state; prevent double submit.
7. **Preserve data** on failure; never wipe the form.
8. **Verify** keyboard-only completion and mobile.

## Design standards

- Label above field; required marker `*` with legend.
- Help text under field in `--sub`; error replaces hint.
- Inputs: 40–44px tall, 10px radius, clear focus ring.
- Two-column grid on desktop (`col-6`), single on mobile.
- Related fields share a row (city/postal, qty/unit).
- Primary submit at the end, sticky on long forms.
- Destructive/cancel clearly separated.

## Implementation standards

- Reuse `Field`, `Input`, `Select`, `Textarea`, `Check`; new `NumberInput`, `CurrencyInput`, `DateInput`, `Switch`, `Radio` as needed.
- `Field` must link `label htmlFor` to control `id`.
- Use `useForm` where present; map server errors to fields.
- Currency inputs format on blur, store raw number.
- Never submit on Enter inside a textarea for multi-line forms.

## Prohibited practices

- Placeholder-only labels.
- Validation only via `alert()`.
- Clearing the form after a server error.
- Disabling submit with no explanation.
- Required fields discovered only after submit with no summary.

## Common mistakes

| Mistake | Correction |
|---|---|
| Error text not connected | `aria-describedby` + `aria-invalid` |
| Currency as free text | Numeric + formatting |
| Date as text | Date input / picker |
| Save button enabled while saving | Loading + disabled |

## Quality checklist

- [ ] Logical grouping and order.
- [ ] Every field labeled.
- [ ] Inline errors linked and announced.
- [ ] Submit loading + double-submit guard.
- [ ] Data preserved on failure.
- [ ] Keyboard + mobile verified.
- [ ] Number/currency/date formatted correctly.

## ERP examples

- Customer form: identity, contact, credit settings, notes.
- Journal entry line: account select, debit/credit (mutually exclusive), cost center.
- Product form: SKU, name, unit, price, tax, category.

## Collaboration

- Uses **enterprise-ux** for flow.
- Uses **accessibility-audit** for semantics.
- Implements via **frontend-design-implementation**.
