# ERP Deployment History

## Branch
- Working branch: `erp/full-audit-repair`
- Rollback branch: `erp/pre-audit-snapshot` @ bcc17c7 (pushed)

## Pushes
- erp/full-audit-repair pushed to origin (latest commit bf16902).

## CI
- Pending: open draft PR to `main` to trigger `.github/workflows/ci.yml` (postgres:16 service) for migrate diff, seed, typecheck, lint, tests, smoke, backup round-trip.

## Render Deploys (manual, commit 7942957)
- erp-api (srv-dc3scmk9v7es73d4qvmg): deploy dep-dc666049v7es73crbkk0 → live, health /api/v1/health/ready = 200.
- erp-web (srv-dc3scmk9v7es73d4qvlg): deploy dep-dc65shajnfac73dp3vb0 → live, HTTP 200.

## Notes
- Auto-deploy is configured for `main`; manual deploy used commit 7942957 from `erp/full-audit-repair`.
- API key used for this session should be revoked after audit.
