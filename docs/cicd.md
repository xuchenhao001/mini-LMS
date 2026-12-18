# Production release notes

`.github/workflows/ci.yml` is the source of truth for checks and release steps. This note records only operational judgment that the YAML cannot explain.

- **Migrations run before app deployment, never inside Vercel builds.** Preview builds, redeploys, retries, and rollbacks must not hold DDL credentials or race production. `main` deploys through the `production` environment after the migration job succeeds; the job and deploy share a non-cancelling concurrency group.
- **Migrate forward-compatibly.** Prefer expand → backfill → deploy → contract. Migrations are forward-only: rolling back Vercel restores the app, not the database. Take a backup/PITR checkpoint before destructive changes.
- **Secrets live in the GitHub `production` environment, not in Vercel runtime config.** Required migration/deploy secrets: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_ID`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`. Vercel runtime variables hold only app config from `.env.example`.
- **If migrations were ever applied outside the CLI**, reconcile `supabase migration list --remote` with `migration repair` before the next automated release.
- **Manual production redeploy:** run the workflow on `main` via `workflow_dispatch`. Rotate tokens in their provider dashboards and update the GitHub environment secret; never commit them or put them in `.env.local`.
