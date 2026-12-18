# CI/CD — GitHub Actions + Supabase + Vercel

The repository uses a single GitHub Actions workflow
(`.github/workflows/ci.yml`) as the release orchestrator:

```
Pull request
  ├─ quality: lint, typecheck, unit/component tests, production build
  └─ database-and-e2e: local Supabase, pgTAP, PostgREST integration, Playwright E2E

Push to main / manual workflow_dispatch
  ├─ quality + database-and-e2e must pass
  ├─ migrate-production (environment: production)
  │    ├─ supabase db push --remote <project> --dry-run --yes
  │    └─ supabase db push --remote <project> --yes
  └─ deploy-production (needs migrate-production)
       ├─ vercel pull --environment=production
       ├─ vercel build --prod
       └─ vercel deploy --prebuilt --prod --yes --verify
```

Production migration and deployment share a non-cancelling concurrency group
(`production-release`), so two merges cannot migrate or deploy at the same
time. PR runs cancel superseded runs; main runs do not cancel an in-flight
production release.

## Why migrations are not run by Vercel

Vercel builds run for previews, manual redeploys, retries and rollbacks. They
must not hold database DDL credentials or race each other against production.
`vercel.json` disables automatic Git production deployments for `main`
(`git.deploymentEnabled.main = false`); GitHub Actions applies migrations first
and then deploys the prebuilt artifact with the Vercel CLI. Preview Git
deployments for feature branches remain available — point their environment
variables at a preview/staging Supabase project (or Supabase Branching), not
production.

## GitHub environment and secrets

Create the `production` environment (restricted to the `main` branch) and add
these **environment secrets** on
`xuchenhao001/mini-LMS → Settings → Environments → production`:

| Secret | Source / purpose |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Supabase personal access token (`sbp_…`) from Account → Access Tokens. Used by the CLI for `--remote` migration commands. |
| `SUPABASE_PROJECT_ID` | Hosted project ref (`udxvndkgbaotpqucphuj`). |
| `VERCEL_TOKEN` | **Classic** Vercel personal access token (Account → Tokens), scoped to the `mini-lms` project. OAuth CLI tokens cannot be used for durable CI and cannot create new tokens via API. |
| `VERCEL_ORG_ID` | `team_6TClKW6aFDIXYJJurtIRwELw` |
| `VERCEL_PROJECT_ID` | `prj_LXXzU6QkNFRhRr5xEsItmHfHMof6` |

The workflow uses `permissions: contents: read`; no write GitHub token is
needed. Never place `SUPABASE_ACCESS_TOKEN`, database passwords or service-role
keys in Vercel runtime variables. Vercel production environment variables
hold only application runtime config (`NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`,
`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`).

## Migrating safely

- Migrations run **before** the new app deployment. Keep schema changes
  backward-compatible with the currently deployed app (expand → backfill →
  deploy → contract), or accept a short breaking window for low-traffic
  releases.
- `supabase db push` uses the CLI migration history
  (`supabase_migrations.schema_migrations`). If migrations were ever applied
  outside the CLI, check `supabase migration list --remote <project>` and
  reconcile with `supabase migration repair` before enabling the workflow.
- Migrations are forward-only: Vercel rollback restores the app, not the
  database. Take a Supabase backup/PITR checkpoint before destructive changes.
- The `--dry-run` step prints the pending migration list in the Actions log so
  reviewers can see exactly what will be applied before it runs.
- If the remote database is already up to date, `db push` exits successfully as
  a no-op, so manual `workflow_dispatch` runs are safe for redeployments.

## Operations and rotation

- Manual production release/redeploy: Actions → CI/CD → Run workflow on `main`
  (uses `workflow_dispatch`).
- Rotate `VERCEL_TOKEN` in the Vercel dashboard and update the GitHub
  environment secret; rotate `SUPABASE_ACCESS_TOKEN` similarly. Tokens should be
  scoped to this project/team and never committed or stored in `.env.local`.
- Vercel CLI version is pinned in the workflow (`vercel@69.4.0`); update it
  deliberately when upgrading Node/Vercel project settings.
- Verify the production alias (`https://mini-lms-lyart-kappa.vercel.app`) with
  `--verify` on each deployment. The `production` GitHub environment records
  the deployment URL and link to the Actions run.
