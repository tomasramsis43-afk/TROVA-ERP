---
name: empty-loading-error-state-design
description: Design of empty, loading, error, offline and partial-data states for the ERP system. Use whenever a screen fetches data, a list can be empty, or a request can fail.
---

# Empty, Loading & Error States

## Role and purpose

Most real-world time is spent in non-happy states. Make them **informative and actionable** so users are never stuck, confused, or misled.

## Activation conditions

Activate when:
- building any data-fetching screen,
- a list can be empty,
- handling API errors, timeouts, permissions, or offline,
- reviewing a page before release.

## Detailed workflow

1. **Enumerate states**: initial loading, refreshing, empty (no data), empty (no results for filter), error, permission denied, offline, partial.
2. **Design each** with: icon/illustration, title, explanation, primary action, secondary (retry/clear filters).
3. **Loading**: skeletons matching final layout; spinner only for actions.
4. **Empty vs no-results**: different copy and different action.
5. **Error**: human message + retry + support hint; never raw stack traces.
6. **Offline**: banner + queued-action hint where applicable.
7. **Verify** by forcing each state.

## Design standards

- Skeletons mirror real layout dimensions; no layout shift on load.
- Empty state icon in `--sub`; title 15–17px; body `--sub`.
- Always offer a next step (create, clear filters, retry).
- Error uses `--danger` sparingly; message in Arabic.
- Loading text: "جارٍ التحميل…" with ellipsis.
- Never show `0` while loading — show skeleton.
- Partial data: label what's missing.

## Implementation standards

- Reuse `Loading`, `EmptyState`, `Alert`, `ErrorNote`; add `Skeleton`, `ErrorState`.
- Distinguish `isLoading` vs `isFetching` (refetch shouldn't blank the table).
- Map `ApiError` status: 401 → redirect, 403 → permission state, 404 → not found, 5xx → retry.
- Keep filters visible in empty/error states.

## Prohibited practices

- Blank white screen on error.
- Infinite spinner with no retry.
- "لا توجد بيانات" for both empty and filtered-empty.
- Toast-only errors for page-level failures.
- Fake placeholder rows that look like data.

## Common mistakes

| Mistake | Correction |
|---|---|
| Spinner replaces whole page | Skeleton sections |
| Error clears user input | Preserve state |
| Empty state without CTA | Add primary action |
| Retry without backoff | Disable while retrying |

## Quality checklist

- [ ] All states designed and reachable.
- [ ] Skeleton matches layout.
- [ ] Empty vs no-results distinct.
- [ ] Error actionable and human.
- [ ] Permission/offline handled.
- [ ] No fake data.

## ERP examples

- Sales list empty: "لا توجد فواتير بعد" + "إنشاء فاتورة".
- Filtered empty: "لا نتائج لهذا البحث" + "مسح الفلاتر".
- API down: alert + "إعادة المحاولة".
- 403: "ليس لديك صلاحية" + contact admin.

## Collaboration

- Implements with **frontend-design-implementation**.
- Uses **micro-interactions** for transitions.
- Audited by **usability-testing-and-quality-review**.
