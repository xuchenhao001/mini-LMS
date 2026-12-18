# Contour Learning Hub — Mini-LMS

A consultation booking and management app for Contour Education students, with a read-only admin register. Built with Next.js 16, Supabase (Postgres, Auth, PostgREST), shadcn/ui, Tailwind CSS v4, Zod, and pnpm.

## Local setup

Requirements: Node.js 20.9+, pnpm, Docker, and free ports 3000 and 54321–54324.

```bash
pnpm install
pnpm db:start
pnpm db:reset
cp .env.example .env.local   # fill from `pnpm db:status`
pnpm dev
```

Open <http://localhost:3000>. Local seed accounts all use password `contour-demo-123`:

| Role | Email |
| --- | --- |
| Student | `mia.chen@example.com` |
| Student | `leo.williams@example.com` |
| Admin | `admin@contour.example` |

`supabase/seed.sql` is local-only. Never run it against a hosted or shared database.

## Verification

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm db:test
pnpm test:integration
pnpm test:e2e
```

Database, integration, and browser tests need the local Supabase stack running. `pnpm db:types` regenerates and formats `lib/supabase/database.types.ts`; CI runs the same checks plus a generated-types drift check.

## Operations

Promote an admin out-of-band with trusted SQL; there is no in-app promotion path:

```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = 'person@example.com');
```

Apply migrations with `supabase db push --remote "$SUPABASE_PROJECT_ID"`; CI applies pending migrations and then triggers a Vercel production build/deploy (see [`docs/cicd.md`](docs/cicd.md)). API contract: [`docs/openapi.yaml`](docs/openapi.yaml). System rationale: [`docs/architecture.md`](docs/architecture.md), [`DESIGN.md`](DESIGN.md), and [`docs/adr/`](docs/adr/).
