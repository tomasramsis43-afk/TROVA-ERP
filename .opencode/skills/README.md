# Repository Agent Skills Index

All skills live in `.opencode/skills/<name>/SKILL.md` and use YAML frontmatter (`name`, `description`) so the coding agent can discover them natively.

---

## Design skills (20)

| # | Skill | Use when |
|---|---|---|
| 1 | [`design-director`](./design-director/SKILL.md) | Cross-screen visual decisions, conflicts, final approval |
| 2 | [`premium-ui-design`](./premium-ui-design/SKILL.md) | Craft-level polish of surfaces, cards, hierarchy |
| 3 | [`enterprise-ux`](./enterprise-ux/SKILL.md) | Workflow efficiency, information architecture |
| 4 | [`design-system-engineer`](./design-system-engineer/SKILL.md) | Tokens, primitives, CSS architecture |
| 5 | [`rtl-arabic-expert`](./rtl-arabic-expert/SKILL.md) | Directionality, Arabic typography, mixed text |
| 6 | [`dashboard-visualization`](./dashboard-visualization/SKILL.md) | Charts, KPI visuals, dashboard layout |
| 7 | [`responsive-interface`](./responsive-interface/SKILL.md) | Breakpoints, adaptive layouts, mobile tables |
| 8 | [`micro-interactions`](./micro-interactions/SKILL.md) | Motion, feedback, transitions |
| 9 | [`frontend-design-implementation`](./frontend-design-implementation/SKILL.md) | Shipping design as typed React/CSS |
| 10 | [`accessibility-audit`](./accessibility-audit/SKILL.md) | WCAG, keyboard, focus, ARIA |
| 11 | [`enterprise-navigation-architect`](./enterprise-navigation-architect/SKILL.md) | Sidebar, topbar, wayfinding, permissions |
| 12 | [`advanced-data-table-design`](./advanced-data-table-design/SKILL.md) | Sorting, filtering, selection, bulk actions |
| 13 | [`financial-dashboard-design`](./financial-dashboard-design/SKILL.md) | Revenue, P&L, receivables, trial balance |
| 14 | [`inventory-management-ux`](./inventory-management-ux/SKILL.md) | Stock, transfers, counts, batches |
| 15 | [`forms-and-validation-design`](./forms-and-validation-design/SKILL.md) | Form layout, inputs, validation |
| 16 | [`typography-and-visual-hierarchy`](./typography-and-visual-hierarchy/SKILL.md) | Type scale, Arabic/Latin pairing |
| 17 | [`design-consistency-auditor`](./design-consistency-auditor/SKILL.md) | Detecting visual drift before merge |
| 18 | [`empty-loading-error-state-design`](./empty-loading-error-state-design/SKILL.md) | Non-happy states, offline, permissions |
| 19 | [`mobile-operations-ux`](./mobile-operations-ux/SKILL.md) | Field app, reps, routes, offline |
| 20 | [`usability-testing-and-quality-review`](./usability-testing-and-quality-review/SKILL.md) | Task testing, QA, release verdict |

---

## Operational skills (existing)

| Skill | Domain |
|---|---|
| [`accounting-finance`](./accounting-finance/SKILL.md) | Chart of accounts, journal, ledger, statements |
| [`egypt-localization`](./egypt-localization/SKILL.md) | Arabic, EGP, dates, local rules |
| [`erp-architecture`](./erp-architecture/SKILL.md) | Module map, boundaries |
| [`frontend-ui`](./frontend-ui/SKILL.md) | Web/mobile UI rules (see note) |
| [`hr-management`](./hr-management/SKILL.md) | Employees, attendance, payroll |
| [`inventory-warehouse`](./inventory-warehouse/SKILL.md) | Inventory domain logic |
| [`nestjs-backend`](./nestjs-backend/SKILL.md) | API modules, DTOs, guards |
| [`performance-audit`](./performance-audit/SKILL.md) | Query and page performance |
| [`postgres-prisma`](./postgres-prisma/SKILL.md) | Schema, migrations, queries |
| [`rbac-security`](./rbac-security/SKILL.md) | Roles, permissions, tenant isolation |
| [`testing-qa`](./testing-qa/SKILL.md) | Test strategy and execution |
| [`treasury-banking`](./treasury-banking/SKILL.md) | Cash, banks, cheques, reconciliation |

> **Note:** `frontend-ui` predates the design-system work. For visual/UI decisions prefer the 20 design skills; treat `frontend-ui` as domain context only.

---

## How skills compose

```
design-director
   ├─ premium-ui-design ── typography-and-visual-hierarchy
   ├─ design-system-engineer ── frontend-design-implementation
   ├─ enterprise-ux ── enterprise-navigation-architect
   ├─ rtl-arabic-expert
   ├─ accessibility-audit
   ├─ dashboard-visualization ── financial-dashboard-design
   ├─ advanced-data-table-design
   ├─ inventory-management-ux ── mobile-operations-ux
   ├─ forms-and-validation-design
   ├─ responsive-interface ── micro-interactions
   ├─ empty-loading-error-state-design
   ├─ design-consistency-auditor
   └─ usability-testing-and-quality-review
```

---

## Governance

- `AGENTS.md` — repository rules for agents
- `docs/design/DESIGN_GOVERNANCE.md` — design system governance
- `docs/design/DESIGN_REVIEW_CHECKLIST.md` — pre-merge review
