# Deploying on Neon (database) + Render (API and web)

Time: about 30 minutes, no server administration needed.

## 1. Database on Neon
1. Create an account at neon.tech and a new project (choose the region closest to your users).
2. Open the project dashboard, click **Connect**, turn **off** "Connection pooling", and copy the connection string.
   It looks like `postgresql://user:password@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`.
   Keep it secret: it is the password to all your data.

## 2. API and web on Render
1. Push this repository to your GitHub account (already done if you are reading this there).
2. At render.com choose **New > Blueprint**, connect GitHub and select this repository. Render reads `render.yaml` and proposes two services: `trova-erp-api` and `trova-erp-web`.
3. Fill the values it asks for:
   - `DATABASE_URL`: the Neon string from step 1.
   - `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`: your administrator login (use a strong password).
   - `API_URL`: leave empty for now.
4. Click **Apply**. Wait until `trova-erp-api` shows **Live** (the first build takes several minutes; on start it creates the tables and the chart of accounts by itself).
5. Open `trova-erp-api` and copy its address (for example `https://trova-erp-api-xxxx.onrender.com`). Check `<address>/api/v1/health` shows `ok`.
6. Open `trova-erp-web` > Environment, set `API_URL` to `<address>/api/v1`, and save. It redeploys.
7. Open the `trova-erp-web` address, sign in with the administrator email and password.

## 3. Mobile app and desktop program
In the mobile app's login screen, type the API address (`https://trova-erp-api-xxxx.onrender.com`). The desktop program opens the `trova-erp-web` address.

## 4. Deploying a non-default branch (PR validation)

The Blueprint uses `autoDeploy: true` and has no `branch` override, so Render tracks the repository's default
branch (`main`). To deploy a feature branch such as `feature/complete-financial-management` without merging it:

1. Open the `trova-erp-api` service in Render, go to **Settings → Build & Deploy**, and set the branch to
   `feature/complete-financial-management`.
2. Trigger **Manual Deploy → Deploy latest commit**. Do the same for `trova-erp-web` if the branch also changes UI code.
3. Confirm the API start logs show the migration count from that branch. On `c003fa3` this must be
   `27 migrations found`; the old `26 migrations found` and `Migration recovery: migration history not present
   yet (fresh database)` output mean Render is still deploying `main`.
4. After validation, either leave the branch selected intentionally or restore `main` after merging the PR.

Do not run `prisma db push`, seed resets, or manual SQL against the production Neon database to work around a
P3009 failure: use the branch's idempotent migrations and the corrected recovery script instead.

## Current TROVA ERP deployment

TROVA ERP runs on its own infrastructure, separate from the original ERP project:

| Part | Where | Address |
|---|---|---|
| Database | Neon project `TROVA-ERP` (Frankfurt), database `trova_erp` | (secret, set in Render) |
| API | Render service `trova-erp-api` (Frankfurt) | https://trova-erp-api.onrender.com/api/v1 |
| Web | Render service `trova-erp-web` (Frankfurt) | https://trova-erp-web.onrender.com |

Both services should deploy `main` (merged on 2026-12-14). If a service still shows another branch, set it to `main`
under **Settings → Build & Deploy → Branch**. The mobile app (`apps/mobile/app.json` `extra.apiUrl`) and the
desktop program (`desktop/config.json`) point at these addresses by default.

## Good to know
- Render's free plan puts a service to sleep after 15 idle minutes; the next request waits about a minute. For real work use the paid Starter plan for `trova-erp-api` (about 7 USD/month) so representatives can sync at any time. Neon's free plan also pauses an idle database and wakes it on demand.
- Backups: Neon keeps point-in-time history (length depends on the plan) and you can also run `infrastructure/scripts/backup.sh` against the Neon connection string. Do a backup before every update.
- Updating: when new code is pushed to GitHub, Render redeploys automatically and applies new database migrations on start.
