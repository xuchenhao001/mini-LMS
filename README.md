# Contour Learning Hub — Mini-LMS

A full-stack consultation booking and management mini-LMS built for the Contour Education technical task. Students can sign up, book consultations, mark them complete or incomplete, reschedule them and cancel them. Users with an **Admin** role get a read-only register of every consultation across the system.

**Stack:** Next.js 16 (App Router) · TypeScript · Supabase (Postgres, Auth, `supabase-js`, `supabase-ssr`, CLI) · shadcn/ui · Tailwind CSS v4 · Zod · pnpm.

For the system design, data model, RLS matrix, API contract and decision log, see [`docs/architecture.md`](docs/architecture.md).

---

## Features

- **Authentication:** email + password sign up, sign in and sign out using Supabase Auth and cookie-backed sessions through `@supabase/ssr`, with a PKCE `/auth/callback` handler for email-confirmation links.
- **Student dashboard:** lists only the signed-in student's consultations, ordered with upcoming scheduled bookings first. Each active booking has:
  - **Mark complete / Mark incomplete** (toggles between `completed` and `scheduled`).
  - **Reschedule** (dialog with a `datetime-local` picker; future times only).
  - **Cancel** (confirmation dialog; leaves the booking in history as `cancelled`).
- **Booking form:** first name, last name, reason for consultation and date/time. Creates a consultation for the signed-in student; names are prefilled from the student's latest booking.
- **Admin view (`/admin`):** a read-only register of every consultation with summary counts, student names and IDs, reasons, scheduled times and statuses. Non-admins are redirected; admins have no API or database write policy for other students' consultations.
- **Roles in the database:** `profiles.role` is a Postgres enum (`student` | `admin`). A trigger creates every new user as a student and ignores role values in user metadata. There is no self-promotion path.
- **Database migrations and RLS:** one SQL migration creates enums, tables, constraints, indexes, triggers, functions, least-privilege grants and Row Level Security policies. Local seed data is included separately.
- **REST API for consultations:** `GET`, `POST` and `PATCH` Route Handlers with Zod validation, consistent JSON errors and no-store headers. Server Actions are used only for the authentication flows.
- **UI:** shadcn/ui components styled with Contour's design language — deep navy ink, warm cream ground, electric-lime primary actions, blue highlight blocks, rounded cards and pill buttons.

---

## Prerequisites

- **Node.js 20.9 or newer** (built and tested on Node 26.13.1).
- **pnpm** via Corepack (`corepack enable`) or a global install. The exact version is pinned in `package.json` (`pnpm@12.23.0`).
- **Docker Desktop** (or Podman) for the local Supabase stack. Docker is only needed when running Supabase locally; a hosted Supabase project works without it.
- Free local ports `3000` (Next.js) and `54321`–`54324` (Supabase local stack).
- The Supabase CLI is already a pinned dev dependency (`supabase@3.6.0`); you do **not** need a global install when using the `pnpm db:*` scripts.

---

## Quick start (local Supabase)

Run everything from the repository root. Use the `pnpm db:*` scripts so the pinned CLI and `supabase/config.jsonc` are used.

```bash
# 1. Install dependencies
pnpm install

# 2. Start local Supabase (Docker must be running; first run downloads images)
pnpm db:start

# 3. Recreate the local database from migrations and load local demo data
pnpm db:reset
```

`pnpm db:status` prints the local API URL, Studio URL and keys. Copy `.env.example` to `.env.local`, then fill in the URL and publishable key:

```bash
cp .env.example .env.local
```

```dotenv
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<Publishable key from `pnpm db:status`>
```

Use the **publishable** key (the local CLI may label the equivalent legacy key **anon**). Never put the secret/service-role key in a `NEXT_PUBLIC_*` variable.

```bash
# 4. Start the app
pnpm dev
```

Open <http://localhost:3000>. The included `supabase/config.jsonc` sets the Auth Site URL to `http://localhost:3000` and allows redirects for `http://localhost:3000/**` and `http://127.0.0.1:3000/**`.

> `supabase/seed.sql` is for local development only. It writes confirmed demo users directly into the local Auth schema so they can sign in immediately. Never run it against a hosted or production database.

### If the database was started before `.env.local` existed

The local stack itself does not depend on your Next.js env file. Update `.env.local` from `pnpm db:status` whenever local keys change, then restart `pnpm dev`.

---

## Demo accounts (local seed only)

All three accounts use the password **`contour-demo-123`**.

| Role | Email | What to try |
| --- | --- | --- |
| Student | `mia.chen@example.com` | Two scheduled bookings and one completed booking. Mark complete/incomplete, reschedule, cancel and book a new consultation. |
| Student | `leo.williams@example.com` | Used to verify isolation: Mia cannot see or change Leo's bookings. |
| Admin | `admin@contour.example` | Sees the **All consultations** link in the sidebar and a read-only register of every booking. |

New accounts created through `/signup` are always **students**.

### Promoting an admin

Admins are assigned out-of-band with trusted SQL — never through application code, user metadata or an API endpoint. In the Supabase dashboard SQL editor (or `psql` against your project), run:

```sql
update public.profiles
set role = 'admin'
where id = (
  select id
  from auth.users
  where email = 'person@example.com'
);
```

Then sign out and sign back in (or refresh) so the app reloads the profile role. The role check reads the database on each request, so no JWT change is required.

To demote an admin, set `role = 'student'`.

---

## How to use the app

1. Open `/` for the landing page and choose **Create account**.
2. Sign up with an email and password (8+ characters), or use a local demo account on `/login`.
3. On the **Dashboard**, select **Book consultation** and fill in first name, last name, reason and date/time. The four-field form calls `POST /api/consultations`; on success the new booking appears on the dashboard.
4. Use the buttons on each active booking card:
   - **Mark complete** sets status to `completed`. **Mark incomplete** sets it back to `scheduled`.
   - **Reschedule** opens a dialog with a date/time picker. The new time must be in the future; saving sets status to `scheduled` (so rescheduling a completed booking reopens it).
   - **Cancel** asks for confirmation, then sets status to `cancelled`. Cancelled bookings stay in the list as history and have no further actions.
5. Sign in as an admin and open **All consultations** from the sidebar. The register is read-only; there are no edit, reschedule or cancel controls, and the API/database reject admin writes to other students' rows.
6. **Sign out** clears the Supabase session cookies and returns to the landing page.

Times are stored as UTC `timestamptz` instants. `datetime-local` inputs are interpreted in the browser's local timezone, converted to UTC before sending, and displayed in the viewer's locale/timezone after hydration (the server renders a deterministic UTC fallback first, then the client switches to the browser's timezone).

---

## API reference

All endpoints live under `/api/consultations`, require a valid Supabase session cookie (verified JWT claims), return `Cache-Control: private, no-store`, and let Row Level Security scope rows.

### Response envelopes

Success:

```json
{ "data": { "...": "consultation row or array of rows" } }
```

Error:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Choose a date and time in the future.",
    "fieldErrors": { "scheduledAt": ["Choose a date and time in the future."] }
  }
}
```

Codes: `bad_request`, `validation_error`, `unauthenticated`, `forbidden`, `not_found`, `conflict`, `internal_error`.

| Method & path | Auth | Body | Behaviour | Statuses |
| --- | --- | --- | --- | --- |
| `GET /api/consultations` | Any signed-in user | — | Rows visible to the caller under RLS, ordered by `scheduled_at` ascending: own rows for a student, every row for an admin. | `200`, `401` |
| `POST /api/consultations` | Any signed-in user | `{ firstName, lastName, reason, scheduledAt }` | Creates a booking for the caller. `studentId` is derived from the session and never read from the client. `scheduledAt` must be an ISO instant with timezone and in the future. | `201`, `400`, `401`, `422` |
| `PATCH /api/consultations/:id` | Owner student | `{ scheduledAt }` or `{ status }` — exactly one | Reschedules and reopens as `scheduled`, or changes status to `completed`, `scheduled` or `cancelled`. Only the student who owns an active (non-cancelled) row can write. | `200`, `400`, `401`, `403` (admin on another student's row), `404`, `409` (already cancelled), `422` |

Examples:

```bash
# List the signed-in caller's visible consultations (use your own cookie in a real request)
curl http://localhost:3000/api/consultations

# Create a consultation (authenticated browser/API client)
curl -X POST http://localhost:3000/api/consultations \
  -H "Content-Type: application/json" \
  -d '{"firstName":"Mia","lastName":"Chen","reason":"Maths Methods 1/2 — calculus.","scheduledAt":"2027-02-10T05:30:00.000Z"}'

# Mark complete / incomplete / cancelled
curl -X PATCH http://localhost:3000/api/consultations/<id> \
  -H "Content-Type: application/json" -d '{"status":"completed"}'

# Reschedule
curl -X PATCH http://localhost:3000/api/consultations/<id> \
  -H "Content-Type: application/json" -d '{"scheduledAt":"2027-02-12T06:00:00.000Z"}'
```

The browser app calls these endpoints with the session cookies automatically. There is intentionally **no `DELETE` endpoint**; cancelling is a status change that preserves history.

**Why `GET /api/consultations` returns everything for admins:** it reflects what RLS allows the caller to read. Pages that need a narrower scope add explicit filters — the student dashboard and booking-form prefill always filter by the signed-in user's `student_id`, while `/admin` reads the full admin-visible set.

---

## Database, migrations and roles

- Migration: [`supabase/migrations/20261218000000_init_mini_lms.sql`](supabase/migrations/20261218000000_init_mini_lms.sql)
- Local seed: [`supabase/seed.sql`](supabase/seed.sql)
- Local Supabase config: [`supabase/config.jsonc`](supabase/config.jsonc) (generated by Supabase CLI v3.6; the CLI is pinned in `package.json`)
- TypeScript database types: [`lib/supabase/database.types.ts`](lib/supabase/database.types.ts) mirrors the migration so the app type-checks without Docker. After changing the schema, run `pnpm db:types` against a running local stack to regenerate from the live database.

### Schema at a glance

| Table | Columns | Notes |
| --- | --- | --- |
| `profiles` | `id` (PK → `auth.users.id`), `role` (`student` \| `admin`), `created_at`, `updated_at` | One row per Auth user. Created by trigger; role defaults to `student`. |
| `consultations` | `id` (PK), `student_id` (→ `profiles.id`), `first_name`, `last_name`, `reason`, `scheduled_at timestamptz`, `status` (`scheduled` \| `completed` \| `cancelled`), `created_at`, `updated_at` | Non-empty/length checks, update trigger, indexes on `(student_id, scheduled_at)` and `scheduled_at`. |

### Security in brief

- **RLS is the authority.** Students select/insert/update only their own consultations; inserts must be their own and `scheduled`; updates are blocked once a row is `cancelled`. Admins get a `SELECT` policy across all consultations and **no admin write policy**. There is no delete privilege or delete policy.
- **Least-privilege grants.** Authenticated clients may read profiles (RLS narrows to their own), select consultations, insert only `student_id, first_name, last_name, reason, scheduled_at`, and update only `scheduled_at, status`. Names, reason, owner, timestamps and role cannot be forged.
- **Trigger-enforced student role.** `handle_new_user` is `security definer`, has a fixed empty `search_path`, and inserts `role = 'student'` regardless of metadata. It backfills profiles for pre-existing Auth users too.
- **Admin helper.** `is_admin()` is a read-only `security definer` boolean function with `search_path = ''`; execute is granted only to `authenticated`.
- **No service-role key in application runtime.** The app uses the publishable key plus each user's session cookies; all authorization runs through RLS.

Full policy definitions, the privilege matrix and state-transition details are in [`docs/architecture.md`](docs/architecture.md).

### Local reset and type generation

```bash
pnpm db:reset   # drops local DB, replays migrations, runs seed.sql
pnpm db:types   # regenerates lib/supabase/database.types.ts from the local schema
```

---

## Using a hosted Supabase project

The app works with Supabase Cloud too. The local seed is not used.

1. Create a Supabase project (Postgres 17 is a good match for the local config) and install the Supabase CLI if you want to push from the terminal.
2. Apply the migration:

   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref <your-project-ref>
   pnpm exec supabase db push --remote
   ```

   Only the migration under `supabase/migrations` is pushed. Do **not** pass `--include-seed`.

3. In **Authentication → URL Configuration**, set:
   - **Site URL:** your deployed app origin, e.g. `https://your-app.example`.
   - **Redirect URLs:** `https://your-app.example/auth/callback` (and `http://localhost:3000/auth/callback` if you also test a local app against the hosted project).
4. Set the production environment variables on your host:
   - `NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<project publishable key>`
5. Sign up once through the UI, then promote that user to admin with the SQL snippet under [Promoting an admin](#promoting-an-admin) in the Supabase SQL editor.
6. If email confirmation is enabled (the hosted default), the sign-up flow shows a "Check your inbox" panel. Clicking the email link returns through `/auth/callback` (PKCE), exchanges the one-time code for a session and redirects to `/dashboard`.

---

## Design notes: shadcn/ui + Contour's design language

The brief notes that UI styling is not a heavy deciding factor; shadcn/ui was used to save time while applying the visual language of <https://www.contoureducation.com.au/>.

- **Components:** shadcn/ui (`radix-nova` style, Radix primitives) — button, input, label, textarea, dialog, alert dialog, sheet, table, skeleton and Sonner toasts. They live in `components/ui`; theme tokens are in `app/globals.css`.
- **Palette taken from the public Contour site:** warm cream ground `#fff9f1`, deep navy ink `#0c3166`, electric lime `#dcff3f` for the single filled primary action, blue accent `#4d65ff` for focus rings and links, sky highlight `#bdd8ff` for the headline block, plus warm sand surfaces `#f4ece1`.
- **Type and shape:** Manrope (loaded with `next/font`) with heavy, tightly tracked display headings; rounded cards; one pill button family; a highlight block behind a key word in headings; a live HTML preview of the product in the landing hero instead of stock photography.
- **Branding:** the "Contour Learning Hub" lockup and three-line mark are original demo artwork for this assessment, not the production Contour logo. No assets, copy or photography were copied or hot-linked from the production site.
- **Accessibility:** visible labels, errors announced under their fields with `aria-invalid`/`aria-describedby`, focus-visible rings, a skip link on the landing page, keyboard-accessible Radix dialogs, 44px-friendly controls, and reduced-motion fallbacks for the hero entrance animation.
- **Scope note:** the landing page is a compact product overview (hero, how-it-works cards, closing CTA, footer), not a second marketing site. The main effort is in the authenticated app, API, database and security model.

---

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the Next.js dev server. |
| `pnpm build` | Production build (type-checks and compiles). |
| `pnpm start` | Serve the production build. |
| `pnpm lint` | ESLint over the repository. |
| `pnpm typecheck` | Generate Next route types and run `tsc --noEmit`. |
| `pnpm test` | Run the Vitest unit suite (validation, formatting, sorting, redirect safety). |
| `pnpm db:start` | Start the local Supabase stack (Docker). |
| `pnpm db:stop` | Stop the local Supabase stack. |
| `pnpm db:reset` | Rebuild the local database from migrations + `seed.sql`. |
| `pnpm db:status` | Show local Supabase URLs and keys. |
| `pnpm db:test` | Run the pgTAP role/RLS/trigger tests in `supabase/tests/` against the running local stack. |
| `pnpm db:types` | Regenerate TypeScript types from the running local schema. |

---

## Justifications and assumptions

### Stack decisions

- **Removed Better Auth.** The brief explicitly lists `supabase-ssr` and hints at the official `with-supabase` example, which is built around Supabase Auth. Better Auth replaces Supabase Auth with its own cookie sessions and tables; `@supabase/ssr` would become unused, and Better Auth sessions do not populate PostgREST's JWT context for RLS without a custom JWT/JWKS bridge or direct Postgres access. For five auth/CRUD features, Supabase Auth + RLS is fewer moving parts and aligns with the assessment's stack.
- **Removed Drizzle ORM.** Drizzle connects directly to Postgres and does not pass through PostgREST/RLS unless JWT/role context is manually recreated per transaction. Mixing it with `supabase-js` would create two data-access paths. SQL migrations, generated TypeScript types and `supabase-js` cover the task cleanly, and RLS/triggers/policies are SQL-first anyway.
- **pnpm** is the package manager; the version is pinned via `packageManager`. The official Supabase CLI is pinned as a dev dependency so scripts are reproducible without a global install.
- **Next.js 16.5.3** is pinned explicitly (the brief allows v15 or v16). The app uses the App Router, Server Components, Route Handlers, server actions for auth, and Next 16's `proxy.ts` (the renamed middleware) for session refresh.
- **Cache Components is disabled** (`cacheComponents: false`) because every meaningful screen is request-scoped (cookies, per-user Supabase queries). Authenticated pages render dynamically per request with no partial-prerender shell.
- **shadcn/ui** was used as encouraged by the brief. Component source is local (`components/ui`), so styling follows the Contour palette without building a component library from scratch.

### Authentication and API decisions

- **Auth uses Server Actions, everything else uses Route Handlers.** The brief allows actions from the suggested template and prefers APIs over Server Actions for application behaviour. `lib/auth/actions.ts` handles sign in, sign up and sign out; consultations use REST Route Handlers.
- **Session reading uses `auth.getClaims()`**, which verifies the access token (locally with JWKS for asymmetric keys, or via Auth server for symmetric keys). `getSession()` is never trusted for authorization. The proxy only refreshes tokens and copies cookies/cache headers; layouts, pages and Route Handlers re-check identity, and RLS is the final gate.
- **Initial reads happen in Server Components through the RLS-scoped server client** (dashboard, booking-form name prefill, admin register) to avoid a server self-fetch. `GET /api/consultations` provides the same read surface as an API.
- **The `/admin` page guards itself with `requireAdmin()`.** Next.js can render layouts and pages concurrently, so a layout-level check would not reliably run before page code; the page calls the guard directly, and database RLS still determines which rows are visible.
- **No service-role key in runtime.** The publishable key and user cookies are sufficient; there is no privileged bypass path in the app.

### Role model

- Roles are rows (`profiles.role`), not editable JWT metadata. A `security definer` trigger creates every new profile as `student` and ignores `raw_user_meta_data`/`raw_app_meta_data`; promotion happens only through trusted SQL or the local seed.
- RLS policies are permissive and role-specific: own-row student policies plus a read-only admin select policy. There is no admin insert/update/delete policy and no client update privilege on `profiles`, so an admin cannot mutate students' bookings (and a student cannot promote themselves even via direct Supabase/PostgREST requests).
- Column-level grants mean a student can change only `scheduled_at` and `status` on their own active rows. Owner, names and reason are immutable from the client after creation; reason editing was not requested.

### Consultation rules and assumptions

- **Status model:** `scheduled`, `completed`, `cancelled`.
  - Complete/incomplete toggles `scheduled` ↔ `completed`.
  - Reschedule sets a new future `scheduled_at` and returns the consultation to `scheduled` (so a completed consultation that is moved to a new time is open again).
  - Cancel moves any non-cancelled consultation to `cancelled`. `cancelled` is terminal: RLS blocks further updates, the API returns `409`, and the UI shows no actions.
- **No hard deletes.** Cancelled consultations remain visible to students and admins for history. No `DELETE` privilege/policy exists.
- **Reschedule requires a future time** and new bookings reject past times. This rule is enforced in the API (and mirrored in the client) rather than as a `scheduled_at > now()` database check, because `now()` is not immutable and seed/history data legitimately contains past times. Direct PostgREST inserts bypass this business rule but remain limited to the student's own rows and column grants.
- **Timezone:** stored as `timestamptz` (UTC instants). Clients send ISO-8601 instants with an explicit Z/offset; bare local strings are rejected. Displays use the browser's locale/timezone through `Intl`. Server and browser timezones can differ, so `<LocalDateTime>` renders a deterministic UTC fallback during SSR/hydration and switches to the browser's timezone via `useSyncExternalStore` once hydrated — no hydration mismatch and no stale server-timezone text.
- **Names are per consultation**, as requested by the booking form. The form prefills first/last name from the student's latest booking, but there is no separate profile-editing feature.
- **Admin accounts can use the student dashboard/book for themselves** (the sidebar shows both areas for admins), but their dashboard only lists their own bookings because the page filters by `student_id`. The admin register remains read-only for other students' bookings.

### Scope limits and assumptions

- **No pagination/search/filtering** on the lists; this is a mini-LMS with small data volumes. PostgREST returns up to 1,000 rows by default. For a production system, add pagination, admin filters and maybe server-side search.
- **No slot availability, double-booking checks or notifications.** Any future datetime is accepted; the task only requires a booking form with those four fields.
- **No password reset/update or email-change UI.** Not in the listed deliverables. The `/auth/callback` route handles the sign-up email-confirmation flow when enabled on a hosted project.
- **Local sign-up behavior:** `supabase/config.jsonc` keeps `enable_confirmations = false`, so local sign-up returns a session immediately. On hosted projects where confirmation is on, `/signup` shows a "Check your inbox" state and `/auth/callback` (PKCE) completes verification.
- **Local seed caveat:** inserting directly into `auth.users`/`auth.identities` is a local-development convenience and relies on the local Auth schema. It is never part of migrations or for hosted use.
- **`lib/supabase/database.types.ts` is checked in** by hand to match the migration so type-checking/building works before a local stack exists; `pnpm db:types` overwrites it from the live local schema when you change the database.

---

## Verification

### Automated checks

```bash
pnpm lint        # ESLint
pnpm typecheck   # next typegen + tsc --noEmit
pnpm test        # Vitest: 13 files, 172 tests
pnpm build       # Next.js production build

# Requires the local Supabase stack to be running:
pnpm db:test     # pgTAP: 37 assertions for roles, triggers, grants and RLS
```

**Vitest — 172 tests across 13 files**

- **Validation, formatting and sorting:** trimming, limits at and one over the boundaries, missing/non-string fields, real calendar/clock validation of ISO instants (rejecting e.g. 30 February or missing offsets), UTC normalisation for positive and negative offsets, exact-now/past/future boundary checks, strict rejection of unknown or client-owned fields, single-field PATCH payloads, UUID params, `zodFieldErrors` grouping, locale/timezone formatting including day-boundary cases and invalid input, `datetime-local` ↔ UTC round trips, dashboard ordering, status counts and same-origin redirect sanitisation.
- **Route Handlers (`app/api/consultations/**`):** unauthenticated short-circuiting, malformed JSON (`400`), schema and business validation (`422`), check-constraint mapping (`23514` → `422`), database failures (`500` with generic messages and server logging), successful `GET`/`POST`/`PATCH` response envelopes and no-store/Vary headers, session-derived ownership, lookup/filter scoping, admin `403` on another student's row, missing rows and malformed IDs (`404`), terminal cancellation (`409`), conditional-update race (`409`), and the full complete → incomplete → cancel → conflict lifecycle plus reschedule reopening as `scheduled`.
- **Auth actions and guards:** invalid/missing fields, email normalisation, sign-in/sign-up error mapping (bad credentials, unconfirmed email, existing account, weak password, rate limits, disabled sign-ups, network failure, unknown errors), PKCE redirect origin and localhost fallback, immediate-session vs check-email sign-up outcomes, sign-out local-scope fallback, `getClaims()` session parsing, profile loading/errors, `requireProfile`/`requireAdmin` redirects, and the API guard's 401/500 responses.
- **Session plumbing and helpers:** server client cookie adapter (`getAll`/`setAll`, swallowed write failures in Server Components, missing env errors), proxy refresh propagation (refreshed cookies to response and downstream request, repeated `setAll`, cache headers, missing env error), `/auth/callback` code exchange, error redirects and unsafe `next` rejection, and the fetch wrapper's request shape, encoded URLs, error envelopes, malformed/non-JSON/primitive payloads and network failures.

**pgTAP — 37 assertions in `supabase/tests/consultations_rls.test.sql`**

Run with `pnpm db:test` once the local stack is up. The suite runs in a rolled-back transaction with isolated fixture users and checks: trigger-created student profiles (even with admin metadata), function execute privileges, own-row isolation for two students, profile self-only reads, column update/insert restrictions (names, owner, ids, status), booking defaults, complete/incomplete/reschedule/cancel transitions, terminal cancellation, no deletes, blocked self-promotion, admin read-all and read-only behaviour, anonymous denial, and that blocked writes leave data unchanged. The same suite was also verified against a clean PostgreSQL 17 instance with pgTAP loaded.

### Manual checks to run against local Supabase

1. `pnpm db:reset` completes and prints the seeded data.
2. Sign up a new account → lands on an empty dashboard as a **Student**.
3. As Mia: book a consultation → it appears on the dashboard; mark it complete/incomplete; reschedule to a future time; cancel one; confirm cancelled cards have no actions.
4. As Leo (second browser/profile): confirm Mia's consultations are not listed and `/admin` redirects to `/dashboard`.
5. As the admin: open **All consultations**, confirm all seeded and newly booked rows are visible with summary counts, and confirm there are no edit controls.
6. Directly requesting `PATCH /api/consultations/<leo's id>` as Mia returns `404`; as the admin it returns `403`; updating a cancelled consultation returns `409`.
7. Sign out clears the session and visiting `/dashboard` or `/admin` redirects to `/login`.

Run `pnpm db:reset && pnpm db:test` once on your machine to confirm the Supabase CLI/Docker environment end to end.

---

## Project structure

```text
app/
  (auth)/login, (auth)/signup         Auth pages
  (app)/layout.tsx                    Authenticated shell (sidebar + mobile sheet)
  (app)/dashboard                     Student consultation dashboard
  (app)/consultations/new             Booking form page
  (app)/admin                         Admin page guard + read-only register
  api/consultations                   GET/POST + PATCH /[id] Route Handlers
  auth/callback                       PKCE email-confirmation callback
  page.tsx                            Public landing page
  globals.css                         Tailwind v4 + shadcn tokens + Contour palette
proxy.ts                              Next 16 session-refresh entry point
lib/
  api/                                JSON response helpers + Route Handler auth guard
  auth/                               Server Actions, session guards, redirect safety
  consultations/                      Types, Zod schemas, formatting, sorting, fetch helper
  supabase/                           Server client, proxy session refresh, DB types
components/
  app/                                Sidebar + mobile navigation
  auth/                               Auth shell and forms
  brand/                              Demo brand lockup
  consultations/                      Consultation card, booking form, status/date helpers
  ui/                                 shadcn/ui components
supabase/
  config.jsonc                        Local Supabase settings (Auth URLs, seed path)
  migrations/20261218000000_init_mini_lms.sql
  seed.sql                            Local demo users + sample consultations
  tests/consultations_rls.test.sql    pgTAP role, grant and RLS tests
tests/helpers/                        Shared Vitest fixtures and in-memory query double
docs/architecture.md                  Architecture, data model, RLS matrix, API contract, ADRs
```
