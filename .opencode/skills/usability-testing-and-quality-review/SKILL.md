---
name: usability-testing-and-quality-review
description: Evaluation and QA of ERP project usability — task-based testing, heuristic review, regression checks and release sign-off. Use before a release, after a redesign, or when validating a workflow.
---

# Usability Testing & Quality Review

## Role and purpose

Verify that the product is **actually usable**, not merely built. Combine heuristic review, task-based testing, and technical QA into a release verdict.

## Activation conditions

Activate when:
- a stage is complete,
- preparing a release,
- a workflow changed,
- deciding whether design work is "done".

## Detailed workflow

1. **Define tasks** users must complete (e.g., "create and post a sales invoice").
2. **Run heuristic review** (Nielsen + ERP-specific): visibility of status, error prevention, consistency, feedback, efficiency.
3. **Walk each task** keyboard-only and on mobile.
4. **Check technical gates**: typecheck, build, routes, permissions.
5. **Log findings**: severity (blocker/major/minor), evidence, fix.
6. **Re-test** after fixes.
7. **Issue verdict**: ship / ship with known issues / do not ship.

## Design standards

- Every task has a clear success criterion.
- Test with real data shapes (empty, one, many, error).
- Test both roles: admin and limited-permission user.
- Test RTL Arabic and English LTR.
- Measure: steps, errors, dead ends.

## Implementation standards

- Run `npm run typecheck --workspace @erp/web`.
- Run `npm run build --workspace @erp/web`.
- Run existing tests (`apps/web` jest, `apps/api` jest where relevant).
- Smoke-test representative routes with a real server.
- Record commands and results in `docs/design/EXECUTION_PROGRESS.md`.

## Prohibited practices

- Declaring "done" without a build.
- Testing only as an admin.
- Ignoring empty/error states.
- Passing a task with a workaround required.
- Hiding failures.

## Common mistakes

| Mistake | Correction |
|---|---|
| Testing only desktop | Include 390px |
| Only happy path | Include failures |
| No permission test | Use limited role |
| Skipping RTL | Test Arabic first |

## Quality checklist

- [ ] Tasks defined and completed.
- [ ] Heuristics reviewed.
- [ ] Keyboard + mobile tested.
- [ ] Typecheck + build pass.
- [ ] Permission paths tested.
- [ ] Findings prioritized and tracked.
- [ ] Verdict recorded.

## ERP examples

- Task: post a journal entry and see it in the ledger.
- Task: create a purchase order and receive goods.
- Task: limited user cannot see admin nav or post entries.

## Collaboration

- Consumes output of **design-consistency-auditor** and **accessibility-audit**.
- Reports to **design-director**.
- Drives fixes via **frontend-design-implementation**.
