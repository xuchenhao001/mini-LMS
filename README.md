# Contour Learning Hub — Mini-LMS

A full-stack consultation booking and management mini-LMS built for the Contour Education technical task. Students can sign up, book consultations, mark them complete or incomplete, reschedule them and cancel them. Users with an **Admin** role get a read-only register of every consultation across the system.

**Stack:** Next.js 16 (App Router) · TypeScript · Supabase (Postgres, Auth, `supabase-js`, `supabase-ssr`, CLI) · shadcn/ui · Tailwind CSS v4 · Zod · pnpm.

For the visual language, tokens, components, page patterns, UX writing and accessibility rules, see [`DESIGN.md`](DESIGN.md). For the system design, data model, RLS matrix, API contract and decision log, see [`docs/architecture.md`](docs/architecture.md).

---

## Features

- **Authentication:** email + password sign up, sign in and sign out using Supabase Auth and cookie-backed sessions through `@supabase/ssr`, with a PKCE `/auth/callback` handler for email-confirmation links. Session cookies are `HttpOnly` and `Secure` in production (the app has no browser-side Supabase client), and the email-confirmation origin comes from `NEXT_PUBLIC_SITE_URL` when configured.
- **Student dashboard:** lists only the signed-in student's consultations (20 per page, ordered with upcoming scheduled bookings first), with SQL aggregate summary counts. Each active booking has:
  - **Mark complete / Mark incomplete** (toggles between `completed` and `scheduled`).
  - **Reschedule** (dialog with a `datetime-local` picker; future times only).
  - **Cancel** (confirmation dialog; leaves the booking in history as `cancelled`).
- **Booking form:** first name, last name, reason for consultation and date/time. Creates a consultation for the signed-in student; names are prefilled from the student's latest booking.
- **Admin register (`/admin`):** a paginated, read-only register of every consultation (20 per page) with SQL aggregate summary counts, student names and IDs, reasons, scheduled times and statuses. Non-admins are redirected; admins have no API or database write policy for other students' consultations.
- **Roles in the database:** `profiles.role` is a Postgres enum (`student` | `admin`). A trigger creates every new user as a student and ignores role values in user metadata. There is no self-promotion path.
- **Database migrations and RLS:** `20261218000000_init_mini_lms.sql` creates enums, tables, constraints, indexes, triggers, functions, least-privilege grants and Row Level Security policies; `20261218000100_pagination_counts_rules.sql` adds the admin aggregate-count and paged student-list functions, the database future-time trigger, the rate-limit table/function and the prefill index; `20261218000200_student_dashboard_counts.sql` adds the own-rows-only student dashboard count aggregate. Local seed data is included separately.
- **REST API for consultations:** `GET` (paginated), `POST` and `PATCH` Route Handlers with Zod validation, consistent JSON errors, same-origin checks, JSON `Content-Type` + 16 KB body limits, per-user rate limiting and no-store headers. Server Actions are used only for the authentication flows.
- **Server-side hardening:** security headers (CSP, HSTS in production, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `nosniff`) and `poweredByHeader: false` in `next.config.ts`; auth context is memoised with React `cache()` so layout and page guards share one verification and profile lookup per request.
- **UI:** shadcn/ui components styled with Contour's design language — deep navy ink, warm cream ground, electric-lime primary actions, blue highlight blocks, rounded cards and pill buttons. See [`DESIGN.md`](DESIGN.md) for the full system.

---

## Prerequisites

- **Node.js 20.9 or newer** (built and tested on Node 26.13.1).
- **pnpm** via Corepack (`corepack enable`) or a global install. The exact version is pinned in `package.json` (`pnpm@12.23.0`).
- **Docker Desktop** (or Podman) for the local Supabase stack. Docker is only needed when running Supabase locally; a hosted Supabase project works without it. Make sure the `docker` CLI is on your `PATH` (Docker Desktop → Settings → Advanced → CLI tools, or add `%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin` on Windows) — the Supabase CLI shells out to it.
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

Optionally set `NEXT_PUBLIC_SITE_URL` (e.g. `http://localhost:3000` locally, your deployed origin in production) so email-confirmation redirects use a fixed, configured origin instead of the request's `Origin` header. See `.env.example`.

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
5. Sign in as an admin and open **All consultations** from the sidebar. The register is read-only and paged 20 rows at a time; summary counts cover every consultation. There are no edit, reschedule or cancel controls, and the API/database reject admin writes to other students' rows.
6. **Sign out** clears the Supabase session cookies and returns to the landing page.

Times are stored as UTC `timestamptz` instants. `datetime-local` inputs are interpreted in the browser's local timezone, converted to UTC before sending, and displayed in the viewer's locale/timezone after hydration. Until hydration the server renders a deterministic `en-US` UTC fallback explicitly labelled "UTC", then the client switches to the browser's timezone.

---

## API reference

All endpoints live under `/api/consultations` and require a valid Supabase session cookie (verified JWT claims). Every response carries `Cache-Control: private, no-store, max-age=0` and `Vary: Cookie`, and Row Level Security scopes the rows.

State-changing requests (`POST`, `PATCH`) additionally require:

- `Content-Type: application/json` (else `415 unsupported_media_type`).
- A request body of at most 16 KB, checked from `Content-Length` and while streaming so chunked bodies are capped too (else `413 payload_too_large`).
- A same-origin `Origin` header whenever one is present; requests without an `Origin` header (curl, server-to-server) are allowed because session cookies are `SameSite=Lax` (else `403 forbidden`).
- Per-user rate limit through the `consume_rate_limit` RPC: 30 creates and 120 updates per hourly fixed window; exceeding it returns `429 rate_limited` with `Retry-After: 300`.

### Response envelopes

Success:

```json
{ "data": { "...": "consultation row or array of rows" } }
```

`GET` adds pagination metadata:

```json
{
  "data": [{ "id": "…", "status": "scheduled" }],
  "pagination": { "limit": 50, "offset": 0, "total": 120, "hasMore": true }
}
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

Codes: `bad_request`, `validation_error`, `unauthenticated`, `forbidden`, `not_found`, `conflict`, `unsupported_media_type`, `payload_too_large`, `rate_limited`, `internal_error`.

| Method & path | Auth | Input | Behaviour | Statuses |
| --- | --- | --- | --- | --- |
| `GET /api/consultations?limit=&offset=` | Any signed-in user | Query: `limit` 1–100 (default 50), `offset` 0–100,000 (default 0) | Returns rows visible to the caller under RLS, ordered by `scheduled_at` then `id` ascending and paged with `range()`. The envelope is `{ data, pagination: { limit, offset, total, hasMore } }`, where `total` is an exact count across all visible rows, so large registers are never silently truncated. An `offset` past the last row (PostgREST `416`) becomes an empty `200` page with the real `total` from a count-only query; empty `limit=`/`offset=` values are treated as absent (defaults apply). | `200`, `401`, `422`, `500` |
| `POST /api/consultations` | Any signed-in user | `{ firstName, lastName, reason, scheduledAt }` | Creates a booking for the caller. `studentId` is derived from the session and never read from the client. `scheduledAt` must be an ISO instant with timezone and in the future (checked in the API and by the database trigger). Rate limit: 30 per hour. | `201`, `400`, `401`, `403`, `413`, `415`, `422`, `429`, `500` |
| `PATCH /api/consultations/:id` | Owner student | `{ scheduledAt }` or `{ status }` — exactly one | Reschedules and reopens as `scheduled`, or changes status to `completed`, `scheduled` or `cancelled`. Only the student who owns an active (non-cancelled) row can write; cancelled is terminal and the future-time rule is enforced in the API and by the database trigger. Rate limit: 120 per hour. | `200`, `400`, `401`, `403` (cross-origin, or admin on another student's row), `404`, `409`, `413`, `415`, `422`, `429`, `500` |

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

**Why `GET /api/consultations` returns everything for admins (page by page):** it reflects what RLS allows the caller to read. Pages that need a narrower scope add explicit filters or dedicated RPCs — the student dashboard uses `list_student_consultations()` (filtered to `auth.uid()` even for admins) and the booking-form prefill filters by the signed-in user's `student_id`, while `/admin` reads the full admin-visible set one page at a time.

---

## Database, migrations and roles

- Migrations:
  - [`supabase/migrations/20261218000000_init_mini_lms.sql`](supabase/migrations/20261218000000_init_mini_lms.sql) — enums, tables, constraints, indexes, triggers, functions, grants and RLS policies.
  - [`supabase/migrations/20261218000100_pagination_counts_rules.sql`](supabase/migrations/20261218000100_pagination_counts_rules.sql) — `consultation_status_counts()`, `list_student_consultations()`, the `enforce_future_consultation()` trigger, the `rate_limit_windows` table with `consume_rate_limit()`, and the `(student_id, created_at desc)` prefill index.
  - [`supabase/migrations/20261218000200_student_dashboard_counts.sql`](supabase/migrations/20261218000200_student_dashboard_counts.sql) — `student_consultation_status_counts()`, the own-rows-only count aggregate for the student dashboard.
- Local seed: [`supabase/seed.sql`](supabase/seed.sql)
- Local Supabase config: [`supabase/config.jsonc`](supabase/config.jsonc) (generated by Supabase CLI v3.6; the CLI is pinned in `package.json`). `minimum_password_length` is 8, matching the sign-up validation.
- TypeScript database types: [`lib/supabase/database.types.ts`](lib/supabase/database.types.ts) is the CLI-generated output for the schema above, checked in so the app type-checks and builds before a local stack exists. After changing the schema, run `pnpm db:types` against a running local stack to regenerate it.

### Schema at a glance

| Table | Columns | Notes |
| --- | --- | --- |
| `profiles` | `id` (PK → `auth.users.id`), `role` (`student` \| `admin`), `created_at`, `updated_at` | One row per Auth user. Created by trigger; role defaults to `student`. |
| `consultations` | `id` (PK), `student_id` (→ `profiles.id`), `first_name`, `last_name`, `reason`, `scheduled_at timestamptz`, `status` (`scheduled` \| `completed` \| `cancelled`), `created_at`, `updated_at` | Non-empty/length checks, update trigger, indexes on `(student_id, scheduled_at)`, `(scheduled_at)` and `(student_id, created_at desc)`. |
| `rate_limit_windows` | `user_id` (→ `auth.users.id`), `action`, `window_start`, `hits`; PK `(user_id, action, window_start)` | Internal fixed-window API counters. RLS enabled, no policies and no client grants: only `consume_rate_limit()` (security definer) reads/writes it. |

### Functions and RPCs

| Function | Security | Purpose |
| --- | --- | --- |
| `handle_new_user()` | definer, `search_path = ''` | Auth trigger: creates a `student` profile for every new user, ignoring metadata. |
| `is_admin()` | definer, `search_path = ''` | Boolean used by the admin SELECT policy. Executable only by `authenticated`. |
| `enforce_future_consultation()` | invoker, `search_path = ''` | BEFORE INSERT / UPDATE OF `scheduled_at` trigger: rejects times at or before `now()` with `23514` whenever a JWT subject is present (`auth.uid()`), so trusted owner/service writes such as seed data still work. |
| `consultation_status_counts()` | invoker (RLS applies), `search_path = ''` | One aggregate scan returning `total, scheduled, completed, cancelled` for every row the caller can see under RLS (own rows for students, all rows for admins). Used by the admin register summary cards. |
| `student_consultation_status_counts()` | invoker, `search_path = ''` | Same four counts filtered to `student_id = auth.uid()`. Used by the student dashboard summary cards for every role, so an admin visiting their personal dashboard sees totals for their own bookings only — matching the `list_student_consultations()` list next to them. |
| `list_student_consultations(p_limit, p_offset)` | invoker (RLS applies), `search_path = ''` | Paged student dashboard query: filters `student_id = auth.uid()` (even for admins), orders scheduled rows soonest-first then history most-recent-first, clamps limit to 1–100 and offset to ≥ 0. |
| `consume_rate_limit(p_action)` | definer, `search_path = ''` | Atomically increments the caller's hourly window counter for `consultation_create` (limit 30) or `consultation_update` (limit 120), prunes old windows for that user and returns whether the request is within quota. Unknown actions return `false`. Executable only by `authenticated`. |

### Security in brief

- **RLS is the authority.** Students select/insert/update only their own consultations; inserts must be their own and `scheduled`; updates are blocked once a row is `cancelled`. Admins get a `SELECT` policy across all consultations and **no admin write policy**. There is no delete privilege or delete policy.
- **Least-privilege grants.** Authenticated clients may read profiles (RLS narrows to their own), select consultations, insert only `student_id, first_name, last_name, reason, scheduled_at`, and update only `scheduled_at, status`. Names, reason, owner, timestamps and role cannot be forged. `rate_limit_windows` has no client grants at all.
- **Trigger-enforced student role.** `handle_new_user` is `security definer`, has a fixed empty `search_path`, and inserts `role = 'student'` regardless of metadata. It backfills profiles for pre-existing Auth users too.
- **Future-time rule in the database.** The API rejects past/now timestamps with `422`, and the `consultations_enforce_future` trigger raises `23514` for authenticated writes too, so a direct PostgREST call cannot book or reschedule into the past. The API maps both to a `scheduledAt` field error.
- **Paging and counts in SQL.** Dashboard/admin rows are paged with `range()`/RPC `limit`/`offset` (with a PostgREST `416` past-the-end fallback on the API), and summary counts come from SQL aggregates — `student_consultation_status_counts()` for the own-rows dashboard and `consultation_status_counts()` for the RLS-scoped admin register; nothing relies on PostgREST's default 1,000-row cap or on counting one fetched page.
- **Rate limiting in the database.** `consume_rate_limit()` keeps atomic per-user fixed-window counters that work across server instances; the API fails open (logging the error) if the RPC is unavailable, since RLS and constraints still guard writes.
- **Admin helper.** `is_admin()` is a read-only `security definer` boolean function with `search_path = ''`; execute is granted only to `authenticated`.
- **No service-role key in application runtime.** The app uses the publishable key plus each user's session cookies; all authorization runs through RLS.
- **Hardened cookies and headers.** Session cookies are `HttpOnly`, `SameSite=Lax` and `Secure` in production. `next.config.ts` sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and (in production) a CSP and HSTS, and disables `X-Powered-By`.
- **Request hardening.** API mutations enforce JSON `Content-Type`, a 16 KB body cap (checked while streaming), same-origin `Origin` when present, strict Zod schemas and no-store responses.

Full policy definitions, the privilege matrix and the state-transition details are in [`docs/architecture.md`](docs/architecture.md).

### Local reset, type generation and integration tests

```bash
pnpm db:reset          # drops local DB, replays migrations, runs seed.sql
pnpm db:types          # regenerates lib/supabase/database.types.ts from the local schema
pnpm db:test           # pgTAP suite (local stack, rolled-back transaction)
pnpm test:integration  # opt-in Vitest checks against the real local PostgREST/Auth
```

`pnpm test:integration` reads the local API URL and publishable key from `supabase status -o json` and refuses to run against non-local URLs. It signs in with the seeded demo accounts, exercises RLS, grants, the future-time trigger, RPCs and rate limits through real PostgREST, and writes some local demo data (a cancelled booking and rate-limit hits) — run `pnpm db:reset` afterwards for a clean slate.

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

   Only the migrations under `supabase/migrations` are pushed. Do **not** pass `--include-seed`.

3. In **Authentication → URL Configuration**, set:
   - **Site URL:** your deployed app origin, e.g. `https://your-app.example`.
   - **Redirect URLs:** `https://your-app.example/auth/callback` (and `http://localhost:3000/auth/callback` if you also test a local app against the hosted project).
4. Set the production environment variables on your host:
   - `NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<project publishable key>`
   - `NEXT_PUBLIC_SITE_URL=https://your-app.example` (recommended — fixes the email-confirmation redirect origin instead of relying on the request `Origin` header)
5. Sign up once through the UI, then promote that user to admin with the SQL snippet under [Promoting an admin](#promoting-an-admin) in the Supabase SQL editor.
6. If email confirmation is enabled (the hosted default), the sign-up flow shows a "Check your inbox" panel. Clicking the email link returns through `/auth/callback` (PKCE), exchanges the one-time code for a session and redirects to `/dashboard`.

---

## Design

The interface uses shadcn/ui (`radix-nova`) over Tailwind CSS v4, styled with the visual language of <https://www.contoureducation.com.au/>: warm cream grounds, deep navy ink, electric-lime primary actions, soft-blue highlights, pill buttons, rounded cards and Manrope. One system covers three surfaces: the public landing page, the authentication pages and the signed-in workspace.

[`DESIGN.md`](DESIGN.md) is the single source of truth for the design system: brand direction, colour/typography/spacing tokens, component catalogue, page patterns, UX writing, accessibility, motion, responsive rules, review checklist and known deviations. This README and `docs/architecture.md` keep only cross-cutting summaries and link there.

The brief notes styling is not a heavy deciding factor, so the implementation favours shadcn/ui primitives and a small, explicit token set over bespoke CSS. The official Contour logo artwork (horizontal lockup and standalone mark) is bundled locally from <https://www.contoureducation.com.au/> in its approved navy and cream tones, with source URLs and usage rules documented in `components/brand/logo.tsx` and `DESIGN.md`; it is never combined with a custom "Learning Hub" pill or hot-linked from the production CDN. "Contour Learning Hub" remains the product name in copy. No production photography or other remote assets are copied or hot-linked. The landing page links to the official Contour Education website from the header and footer.

---

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the Next.js dev server. |
| `pnpm build` | Production build (type-checks and compiles). |
| `pnpm start` | Serve the production build. |
| `pnpm lint` | ESLint over the repository. |
| `pnpm typecheck` | Generate Next route types and run `tsc --noEmit`. |
| `pnpm test` | Run the Vitest suite (16 unit files; the opt-in integration suite is skipped unless run via `test:integration`). |
| `pnpm test:watch` | Run Vitest in watch mode while developing. |
| `pnpm test:integration` | Run the opt-in PostgREST/Auth integration suite against the running local Supabase stack (refuses non-local URLs). |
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
- **Session reading uses `auth.getClaims()`**, which verifies the access token (locally with JWKS for asymmetric keys, or via Auth server for symmetric keys). `getSession()` is never trusted for authorization. The proxy only refreshes tokens and copies cookies/cache headers; layouts, pages and Route Handlers re-check identity, and RLS is the final gate. `getAuthContext()` is wrapped in React `cache()` so the layout and page guards share one claims verification and one profile query per request.
- **Session cookies are `HttpOnly` and `Secure` in production** (`lib/supabase/cookies.ts`). There is no browser-side Supabase client, so JavaScript never needs to read them; both the server client and the proxy pass `cookieOptions` to `@supabase/ssr`.
- **Initial reads happen in Server Components through the RLS-scoped server client** (dashboard via `list_student_consultations()`, booking-form name prefill, admin register paged with `range()`), to avoid a server self-fetch. Summary cards use the SQL aggregates — `student_consultation_status_counts()` on the dashboard and `consultation_status_counts()` on the admin register — so they stay accurate regardless of page size or PostgREST's 1,000-row cap. `GET /api/consultations` exposes the same read surface, paginated, as an API.
- **The `/admin` page guards itself with `requireAdmin()`.** Next.js can render layouts and pages concurrently, so a layout-level check would not reliably run before page code; the page calls the guard directly, and database RLS still determines which rows are visible.
- **API mutations are hardened.** Route Handlers check `Origin` (when present) before doing work, require `Content-Type: application/json`, cap bodies at 16 KB while streaming, and consume a per-user quota via `consume_rate_limit()` (30 creates / 120 updates per hourly window) before touching the database. The rate-limit check fails open with a log entry if the RPC errors, since RLS, grants and constraints still guard the write. Zod 4 runs in jitless mode (`z.config({ jitless: true })`) so schema parsing never probes `new Function()` under the strict production CSP.
- **Security headers live in `next.config.ts`.** `poweredByHeader: false`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, plus CSP and HSTS in production. The CSP keeps `'unsafe-inline'` for Next.js's inline RSC bootstrap scripts and style attributes; tightening that would require nonce plumbing through the proxy.
- **Email-confirmation redirects use a configured origin.** `NEXT_PUBLIC_SITE_URL` wins when set; otherwise the request `Origin` header is used (local development), then `http://localhost:3000`. `/auth/callback` sanitises `next` with `safeNextPath`, which now also rejects control characters and re-validates the parsed path against an internal origin.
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
- **Reschedule requires a future time** and new bookings reject past times. The rule is enforced in the API and client for immediate feedback **and in the database** by the `consultations_enforce_future` trigger (`enforce_future_consultation()`), which raises `23514` for any write carrying a JWT subject (`auth.uid()`). Trusted owner/service writes such as `seed.sql` and pgTAP fixtures have no `auth.uid()` and can still insert historical rows. The API maps the trigger violation to the same `422` `scheduledAt` field error.
- **Timezone:** stored as `timestamptz` (UTC instants). Clients send ISO-8601 instants with an explicit Z/offset; bare local strings are rejected. Displays use the browser's locale/timezone through `Intl`. Server and browser timezones can differ, so `<LocalDateTime>`/`<LocalDateBadge>` render a deterministic UTC fallback explicitly labelled "UTC" during SSR/hydration and switch to the browser's timezone via `useSyncExternalStore` once hydrated — no hydration mismatch, no stale unlabelled time, and no silent wrong timezone for no-JS readers.
- **Names are per consultation**, as requested by the booking form. The form prefills first/last name from the student's latest booking, but there is no separate profile-editing feature.
- **Admin accounts can use the student dashboard/book for themselves** (the sidebar shows both areas for admins), but their dashboard only lists their own bookings because the page filters by `student_id`. The admin register remains read-only for other students' bookings.

### Scope limits and assumptions

- **Offset pagination, no search/filtering** on the lists. The dashboard and admin register page 20 rows at a time (`?page=`), and `GET /api/consultations` accepts `limit` (1–100, default 50) and `offset` (max 100,000), so nothing silently truncates at PostgREST's 1,000-row cap. Offset paging is simple and sufficient here; very deep offsets on large tables would favour keyset pagination, and admin filters/search are natural next steps.
- **Rate limits are per-user fixed hourly windows** (30 creates, 120 updates). That protects the write API from runaway scripts/abuse; auth endpoints still rely on Supabase Auth's built-in rate limits and no CAPTCHA is configured. Rate-limit windows are pruned opportunistically for the calling user.
- **No slot availability, double-booking checks or notifications.** Any future datetime is accepted; the task only requires a booking form with those four fields.
- **No password reset/update or email-change UI.** Not in the listed deliverables. The `/auth/callback` route handles the sign-up email-confirmation flow when enabled on a hosted project.
- **Local sign-up behavior:** `supabase/config.jsonc` keeps `enable_confirmations = false`, so local sign-up returns a session immediately. On hosted projects where confirmation is on, `/signup` shows a "Check your inbox" state and `/auth/callback` (PKCE) completes verification.
- **Local seed caveat:** inserting directly into `auth.users`/`auth.identities` is a local-development convenience and relies on the local Auth schema. It is never part of migrations or for hosted use.
- **`lib/supabase/database.types.ts` is checked in** as the CLI-generated output for the migrations so type-checking/building works before a local stack exists; `pnpm db:types` regenerates it from the live local schema when you change the database.
- **Supabase CLI 3.6 image note:** with `db.major_version: 17` this CLI version asks for `public.ecr.aws/supabase/postgrest:v17.2`; if that tag is not yet published in your registry mirror, tag the available `postgrest:v17.2-middleware` image locally as `public.ecr.aws/supabase/postgrest:v17.2` before `pnpm db:start`.

---

## Verification

### Automated checks

```bash
pnpm lint        # ESLint
pnpm typecheck   # next typegen + tsc --noEmit
pnpm test        # Vitest: 16 unit files, 297 tests (opt-in integration file skipped)
pnpm build       # Next.js production build

# Requires the local Supabase stack to be running:
pnpm db:test          # pgTAP: 70 assertions for roles, triggers, grants, RLS, RPCs and rate limits
pnpm test:integration # 5 opt-in Vitest checks through real local PostgREST/Auth
```

**Vitest — 297 unit tests across 16 files**

- **Validation, pagination and redirect safety:** trimming, limits at and one over the boundaries, missing/non-string fields, real calendar/clock validation of ISO instants (rejecting e.g. 30 February or missing offsets), UTC normalisation for positive and negative offsets, exact-now/past/future boundary checks, strict rejection of unknown or client-owned fields, single-field PATCH payloads, UUID params, pagination query bounds and defaults, `page` param parsing/clamping and offset maths, `zodFieldErrors` grouping, locale/timezone formatting including day-boundary cases and invalid input, `datetime-local` ↔ UTC round trips, and `safeNextPath` (tab/newline/NUL control-character bypass attempts, dot-segment normalisation into `//host`, percent-encoded separators, same-origin dot-segment normalisation).
- **HTTP helpers and rate limiting:** `readJsonBody` content-type validation (charset allowed, text/plain/form/multipart rejected), malformed and empty JSON, multi-byte UTF-8 split across stream chunks, size failures via `Content-Length` and via a chunked stream without `Content-Length`, exact limit boundary, status/code mapping (`415`/`413`/`400`), JSON envelopes with pagination and extra headers (`Retry-After`), `isAllowedOrigin` (same-origin, cross-origin, malformed/null/non-http Origin, https downgrade, port mismatch, host casing/default-port normalisation, reverse-proxy headers), and `enforceRateLimit` (allow, 429 + `Retry-After`, fail-open with logging).
- **Route Handlers (`app/api/consultations/**`):** unauthenticated short-circuiting, malformed JSON (`400`), schema and business validation (`422`), pagination (`limit`/`offset` bounds, slicing, exact total and `hasMore`, invalid query → `422`, empty `limit`/`offset` treated as defaults, PostgREST `416` past-the-end fallback with count-only query and its failure path), unsupported media type (`415`) and oversized bodies (`413`), cross-origin rejection (`403`) and same-origin allowance, rate-limit quota consumption and `429`, check-constraint mapping (`23514` → `422`, future-trigger message → `scheduledAt` field error), database failures (`500` with generic messages and server logging), successful `GET`/`POST`/`PATCH` response envelopes and no-store/Vary headers, session-derived ownership, lookup/filter scoping, admin `403` on another student's row, missing rows and malformed IDs (`404`), terminal cancellation (`409`), conditional-update race (`409`), and the full complete → incomplete → cancel → conflict lifecycle plus reschedule reopening as `scheduled`.
- **Auth actions and guards:** invalid/missing fields, email normalisation, sign-in/sign-up error mapping (bad credentials, unconfirmed email, existing account, weak password, rate limits, disabled sign-ups, network failure, unknown errors, plus email-field errors for invalid/unauthorized addresses and distinct email-quota messaging), PKCE redirect origin resolution (`NEXT_PUBLIC_SITE_URL` preferred, request `Origin`, localhost fallback), immediate-session vs check-email sign-up outcomes, sign-out local-scope fallback, `getClaims()` session parsing, profile loading/errors, `requireProfile`/`requireAdmin` redirects, and the API guard's 401/500 responses.
- **Session plumbing and helpers:** server client cookie adapter and `HttpOnly`/`Secure` `cookieOptions` (`getAll`/`setAll`, swallowed write failures in Server Components, missing env errors), proxy refresh propagation (refreshed cookies to response and downstream request, repeated `setAll`, `HttpOnly`/`Secure` cookies, cache headers, missing env error), `/auth/callback` code exchange, error redirects, control-character and unsafe `next` rejection, configured site origin, and the fetch wrapper's request shape, encoded URLs, error envelopes, malformed/non-JSON/primitive payloads and network failures.
- **Integration (`tests/integration/postgrest.integration.test.ts`, opt-in via `pnpm test:integration`):** real local Gotrue sign-in for the seeded student/admin accounts, RLS read scoping, `consultation_status_counts()` / `student_consultation_status_counts()` / `list_student_consultations()` parity with visible and own rows, ordering and pagination (including admin scoping so the admin's own dashboard counts/list stay personal), the real PostgREST insert/update path (column grants, forged owner, future-time trigger `23514`, terminal cancellation, admin read-only), and rate-limit RPC grants/quotas including anonymous denial.

**pgTAP — 70 assertions in `supabase/tests/consultations_rls.test.sql`**

Run with `pnpm db:test` once the local stack is up; verified in this revision against the local stack (70/70 pass after `pnpm db:reset`). The suite runs in a rolled-back transaction with isolated fixture users and checks: trigger-created student profiles (even with admin metadata), function execute privileges (all RPCs and the trigger function), own-row isolation for two students, profile self-only reads, column update/insert restrictions (names, owner, ids, status), booking defaults, complete/incomplete/reschedule/cancel transitions, terminal cancellation, no deletes, blocked self-promotion, admin read-all and read-only behaviour, anonymous denial, `consultation_status_counts()` (RLS-scoped) and `student_consultation_status_counts()` (own rows only — for students and for an admin whose own total is zero), `list_student_consultations()` (student scoping, admin scoping, ordering, limit/offset, clamping), the future-time trigger (past insert and past reschedule rejected with `23514`, status-only toggle on a past-dated row allowed), rate-limit windows table denial for clients, and the 30-per-window create quota / unknown-action handling / independent update bucket, plus postcondition checks that blocked writes leave data unchanged.

### Manual checks to run against local Supabase

1. `pnpm db:reset` completes and prints the seeded data.
2. Sign up a new account → lands on an empty dashboard as a **Student**.
3. As Mia: book a consultation → it appears on the dashboard; mark it complete/incomplete; reschedule to a future time; cancel one; confirm cancelled cards have no actions.
4. As Leo (second browser/profile): confirm Mia's consultations are not listed and `/admin` redirects to `/dashboard`.
5. As the admin: open **All consultations**, confirm all seeded and newly booked rows are visible with summary counts, and confirm there are no edit controls. With more than 20 consultations in the local DB, confirm page 1/2 links appear and `?page=999` shows the out-of-range panel with a link back.
6. Directly requesting `PATCH /api/consultations/<leo's id>` as Mia returns `404`; as the admin it returns `403`; updating a cancelled consultation returns `409`; `POST` with `Content-Type: text/plain` returns `415`; a cross-origin `Origin` returns `403`.
7. `GET /api/consultations?limit=1&offset=0` returns one row plus `pagination` with the total across all visible rows and `hasMore: true` when more exist.
8. Sign out clears the session and visiting `/dashboard` or `/admin` redirects to `/login`.
9. In a production build (`pnpm build && pnpm start`), inspect response headers: no `X-Powered-By`, but `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` and `Permissions-Policy` are present, and session cookies carry `HttpOnly; Secure; SameSite=Lax`.

Run `pnpm db:reset && pnpm db:test` once on your machine to confirm the Supabase CLI/Docker environment end to end.

---

## Project structure

```text
app/
  (auth)/login, (auth)/signup         Auth pages
  (app)/layout.tsx                    Authenticated shell (sidebar + mobile sheet)
  (app)/dashboard                     Paged student dashboard + SQL summary counts
  (app)/consultations/new             Booking form page
  (app)/admin                         Admin page guard + paged read-only register
  api/consultations                   GET (paginated)/POST + PATCH /[id] Route Handlers
  auth/callback                       PKCE email-confirmation callback
  page.tsx                            Public landing page
  globals.css                         Tailwind v4 + shadcn tokens + Contour palette
next.config.ts                        Security headers (CSP/HSTS in prod), poweredByHeader off
proxy.ts                              Next 16 session-refresh entry point
lib/
  api/                                HTTP helpers (body/content-type/Origin), auth guard, rate limiter
  auth/                               Server Actions, site-origin resolution, session guards, redirect safety
  consultations/                      Types, Zod schemas, formatting, pagination helpers, fetch helper
  supabase/                           Server client, SSR cookie options, proxy session refresh, DB types
components/
  app/                                Sidebar + mobile navigation
  auth/                               Auth shell and forms
  brand/                              Official Contour logo components (lockup + mark)
  consultations/                      Consultation card, booking form, pagination nav, status/date helpers
  ui/                                 shadcn/ui components
supabase/
  config.jsonc                        Local Supabase settings (Auth URLs, seed path, password length)
  migrations/20261218000000_init_mini_lms.sql
  migrations/20261218000100_pagination_counts_rules.sql
  migrations/20261218000200_student_dashboard_counts.sql
  seed.sql                            Local demo users + sample consultations
  tests/consultations_rls.test.sql    pgTAP role, grant, RLS, RPC and trigger tests (70 assertions)
scripts/test-integration.mjs          Local-only runner for the opt-in PostgREST integration tests
tests/helpers/                        Shared Vitest fixtures and in-memory query double
tests/integration/                    Opt-in local Supabase integration suite
docs/architecture.md                  Architecture, data model, RLS matrix, API contract, ADRs
DESIGN.md                             Design system: tokens, components, surfaces, UX writing, accessibility
```
