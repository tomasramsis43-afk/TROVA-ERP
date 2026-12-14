---
name: mobile-operations-ux
description: Field and mobile UX for ERP project — representatives, routes, deliveries, visits, attendance and offline use. Use for apps/mobile and mobile web layouts used by field staff.
---

# Mobile Operations UX

## Role and purpose

Field staff work **standing, in sunlight, on weak networks**. Design for one-handed use, glanceable status, and resilience when offline.

## Activation conditions

Activate when:
- building mobile screens or the Expo app,
- designing representative/route/visit/delivery flows,
- handling offline data and sync,
- a web page must be usable on a phone in the field.

## Detailed workflow

1. **Identify the field task**: visit customer, take order, collect payment, deliver, check in.
2. **Minimize taps**: prefill context (route, customer), big primary action.
3. **Design glanceable status**: today's visits, completed, pending, amount to collect.
4. **Handle offline**: local queue, clear sync status, conflict messaging.
5. **Design for thumb reach**: primary actions bottom; destructive top/behind confirm.
6. **Large targets, large type, high contrast for sunlight.**
7. **Verify** on small screens and with airplane mode.

## Design standards

- Bottom navigation for 3–5 core destinations.
- Cards over tables.
- One primary action per screen, full-width bottom.
- Status chips: planned / in-progress / done / failed.
- Amounts mono, LTR, prominent.
- Offline badge always visible when offline.
- Forms: numeric keypads, minimal typing, scanner-friendly.

## Implementation standards

- Reuse `apps/mobile` theme tokens (must match web palette).
- Use existing sync/offline engine (`src/core/*`); never bypass it.
- Optimistic UI only with clear pending state.
- Never lose captured data on app kill — persist drafts.
- GPS/photo capture only where the feature exists.

## Prohibited practices

- Desktop tables squeezed onto mobile.
- Tiny tap targets.
- Silent sync failures.
- Blocking the UI while syncing.
- Inventing offline features the backend can't reconcile.

## Common mistakes

| Mistake | Correction |
|---|---|
| Requiring internet to start a visit | Queue locally, sync later |
| No pending indicator | Show sync state per record |
| Multi-step wizard for one action | Single screen |
| Low contrast in sunlight | Strong tokens |

## Quality checklist

- [ ] Core task in ≤3 taps.
- [ ] Offline path works.
- [ ] Sync status visible.
- [ ] Targets ≥44px.
- [ ] Numbers glanceable.
- [ ] No data loss on failure.

## ERP examples

- Rep visit: customer card, visit purpose, order/payment action, check-in.
- Route day: ordered stops, status, next stop.
- Collection: amount due, method, receipt confirmation.

## Collaboration

- Uses **responsive-interface** for web mobile.
- Uses **inventory-management-ux** for stock actions.
- Audited by **usability-testing-and-quality-review**.
