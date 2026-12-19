# Contour Learning Hub — Mini-LMS

A consultation booking and management app for Contour Education students, with role-scoped workspaces for tutors, coordinators and administrators. Built with Next.js 16, Supabase (Postgres, Auth, PostgREST), shadcn/ui, Tailwind CSS v4, Zod, and pnpm.

## Roles

Access is composable RBAC: users can hold several roles (`user_roles`), roles bundle capabilities (`role_permissions`), and Postgres RLS scopes every capability by relationship (own row, assigned tutor row, or organisation-wide).

| Role | Workspace |
| --- | --- |
| Student | Book with an available tutor, view own bookings, reschedule or cancel active scheduled consultations, and give feedback after a completed consultation. |
| Tutor | View assigned consultations, record outcomes, keep private session notes, see grouped student feedback, manage weekly availability, request leave and single-session cover. |
| Coordinator | Team schedule, leave review, cover queue and reassignment, plus the student feedback follow-up queue; no role administration or private notes. |
| Admin | People and roles, tutor activation, organisation scheduling settings, audit log, full consultation register, feedback analytics and follow-up oversight. |

New signups always receive Student through the database trigger. Staff roles are granted from **People & roles** by an admin (or trusted out-of-band SQL).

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
| Tutor | `priya.nair@contour.example` |
| Tutor | `sam.taylor@contour.example` |
| Coordinator | `coordinator@contour.example` |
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
pnpm test:ui
```

Database, integration, and browser tests need the local Supabase stack running. `pnpm test:ui` runs the layout and touch-target regression suite alone; `pnpm test:e2e` includes it with the full browser suite. `pnpm db:types` regenerates and formats `lib/supabase/database.types.ts`; CI runs the same checks plus a generated-types drift check. Workspace layout, density, colour and dialog rules are recorded in [`DESIGN.md`](DESIGN.md) and [`docs/adr/0004-workspace-ui-contract.md`](docs/adr/0004-workspace-ui-contract.md).

## Operations

- **Roles and tutor activation:** use **People & roles** as an admin, or trusted SQL by inserting into `public.user_roles` (and `public.tutor_profiles` with `is_active` for tutors). Deactivating or revoking a tutor blocks new assignments and flags future scheduled consultations for cover.
- **Notifications:** in-app notifications are written transactionally with every workflow. The optional email worker runs separately from the app runtime:

  ```bash
  NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm notifications:dispatch
  ```

  Set `RESEND_API_KEY` and `NOTIFICATION_FROM` to deliver email through Resend; without them the worker logs pending messages and marks them sent. Never expose the service-role key to the Next.js runtime or any `NEXT_PUBLIC_*` variable. Each dispatch run also calls the service-role-only `enqueue_feedback_reminders()` RPC, which creates one 3-day reminder for each unanswered, undismissed feedback invitation; notification email links use `NEXT_PUBLIC_SITE_URL`.
- **Consultation feedback:** completed consultations invite the student to answer **Yes**, **Partly** or **Not yet** to “Did this consultation solve your problem?” for 14 days, with edits allowed for 7 days. Only explicit follow-up requests enter the coordinator/admin triage queue; tutors only ever see grouped summaries from `get_my_feedback_summary()` (suppressed below 5 responses, and themes suppressed below 3 mentions). Admin analytics and CSV exports also suppress cohorts under 5 responses. `feedback.triage` and `feedback.analytics.read` live in the RBAC tables; every reveal, flag, void, note and follow-up change is audited.
- **Migrations and deployment:** apply migrations with `supabase db push --remote "$SUPABASE_PROJECT_ID"`; CI applies pending migrations and then triggers a Vercel production build/deploy (see [`docs/cicd.md`](docs/cicd.md)). API contract: [`docs/openapi.yaml`](docs/openapi.yaml). System rationale: [`docs/architecture.md`](docs/architecture.md), [`DESIGN.md`](DESIGN.md), and [`docs/adr/`](docs/adr/).
