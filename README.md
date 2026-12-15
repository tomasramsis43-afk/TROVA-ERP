# TROVA ERP

نظام إدارة أعمال وتوزيع باللغتين العربية والإنجليزية: مبيعات، مشتريات، مخزون، خزينة وبنوك، محاسبة، موارد بشرية، وفنيين في الميدان.

TROVA ERP is a bilingual (Arabic RTL / English) business and distribution system. It has a web console, a field app for Android and a Windows desktop program, all served by one API.

![Dashboard](docs/design/screenshots/dashboard-light.png)

## What is in this repository

| Path | What it is |
|---|---|
| `apps/api` | NestJS API, Prisma schema and migrations (PostgreSQL) |
| `apps/web` | Next.js web console (installable as a PWA) |
| `apps/mobile` | Expo / React Native field app with offline sync |
| `desktop` | Electron wrapper that opens the web console as a Windows program |
| `packages/accounting-engine` | Decimal money arithmetic and journal-entry invariants |
| `packages/shared-types` | Permissions and types shared by API, web and mobile |
| `infrastructure` | Dockerfiles, backup and restore scripts |
| `scripts` | Repository consistency checks |
| `docs` | Architecture, accounting, design and operations references |

The full map, and the rules for what belongs where, are in [docs/architecture/REPOSITORY_STRUCTURE.md](docs/architecture/REPOSITORY_STRUCTURE.md).

## Run it locally

You need Node.js 20 or newer and Docker (for PostgreSQL and Redis).

```bash
npm ci
cp .env.example .env               # then fill DATABASE_URL, the JWT secrets and SEED_ADMIN_*
npm run db:up                      # PostgreSQL 16 and Redis 7 in Docker
npm run db:migrate
npm run db:seed                    # chart of accounts and the first administrator
npm run dev:api                    # API on http://localhost:3001/api/v1
npm run dev --workspace @erp/web   # web console on http://localhost:3000
```

The web console reads the API address from `API_URL` (default `http://localhost:3001/api/v1`). The mobile app always uses the API address built into `apps/mobile/app.json` (`extra.apiUrl`); there is no server field on its login screen. To point a build at another API, change `extra.apiUrl` and rebuild.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run audit:web-api   # every web call must match a real API route
npm run build
```

API end-to-end tests need a disposable PostgreSQL database. The CI workflow (`.github/workflows/ci.yml`) is the reference sequence.

## Deployment

| Part | Where |
|---|---|
| Database | Neon (PostgreSQL 16) |
| API and web | Render, from `render.yaml` and the Dockerfiles in `infrastructure/docker` |
| Android app | Expo EAS builds and over-the-air updates (`apps/mobile/eas.json`) |
| Windows program | GitHub Actions release (`.github/workflows/desktop-build.yml`) |

Step-by-step guides:
- [Deploy on Neon and Render](docs/operations/deploy-render-neon.md)
- [Server deployment](docs/SERVER_DEPLOYMENT_GUIDE.md)
- [Mobile release](docs/MOBILE_RELEASE_GUIDE.md)
- [Operations runbook](docs/operations/runbook.md)

## Documentation

- [Current status](docs/CURRENT_STATUS.md) and [known limitations](docs/KNOWN_LIMITATIONS.md)
- [Architecture decisions](docs/architecture/), including contracts and installments (ADR 0002) and the field-app plan (ADR 0003)
- [Accounting rules](docs/accounting/rules.md)
- [Brand guide](docs/design/BRAND_GUIDE.md) and [design governance](docs/design/DESIGN_GOVERNANCE.md)
- Rules for contributors and coding agents: [AGENTS.md](AGENTS.md)

## License

Proprietary. See [LICENSE](LICENSE).
