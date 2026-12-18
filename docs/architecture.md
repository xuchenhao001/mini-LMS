# Architecture — Contour Learning Hub Mini-LMS

This document describes how the mini-LMS is put together: runtime architecture, data model, role and RLS design, consultation lifecycle, API contract, frontend structure, security analysis and the decisions behind the stack. It matches the code in this repository; file references point to the implementation.

Visual language, design tokens, component rules, page patterns, UX writing, accessibility and motion are owned by [`DESIGN.md`](../DESIGN.md). This document covers system and product architecture and defers visual/UX specifics there.

---

## 1. Scope and requirements traceability

| Requirement | Implementation |
| --- | --- |
| Authentication (sign up, login, logout) | Supabase Auth via `@supabase/ssr`; Server Actions in `lib/auth/actions.ts`; login/signup pages under `app/(auth)`; PKCE confirmation callback at `app/auth/callback`; session refresh in `proxy.ts` / `lib/supabase/proxy.ts`. |
| Student dashboard listing the student's consultations | `app/(app)/dashboard/page.tsx` calls the own-rows-scoped `list_student_consultations(p_limit, p_offset)` RPC (filtered to `auth.uid()` in SQL, ordered scheduled-first) and `student_consultation_status_counts()` for summary cards; rows render through `ConsultationCard` and `PaginationNav` (20 per page). |
| Mark individual consultations complete/incomplete | Card button calls `PATCH /api/consultations/:id` with `{ status: "completed" }` or `{ status: "scheduled" }`. |
| Booking form creating a consultation (first name, last name, reason, datetime) | `app/(app)/consultations/new/page.tsx` + `components/consultations/booking-form.tsx` call `POST /api/consultations`; only those four fields are submitted (owner/status/defaults are server-controlled). |
| Manage own consultations: reschedule, cancel | Card dialogs call `PATCH /api/consultations/:id` with `{ scheduledAt }` or `{ status: "cancelled" }`. RLS restricts writes to the owner's active rows; the future-time trigger also guards the database. |
| Admin register of all consultations; roles defined | `profiles.role` enum, trigger-enforced student default, read-only admin select policy, `public.is_admin()`, `requireAdmin()` guard in the `/admin` page, paged read-only register with SQL aggregate counts. |
| README with setup, justifications/assumptions, implementation summary | `README.md`. |
| Database migrations + schema | `supabase/migrations/20261218000000_init_mini_lms.sql` + `20261218000100_pagination_counts_rules.sql`; local seed `supabase/seed.sql`; local config `supabase/config.jsonc`; generated types `lib/supabase/database.types.ts`. |
| Prefer APIs over Server Actions | All consultation behaviour uses REST Route Handlers. Server Actions exist only for authentication, which the brief explicitly permits. |

---

## 2. System overview

### 2.1 Context diagram

```mermaid
flowchart LR
  subgraph Client["Browser"]
    UI["React UI<br/>Server + Client Components"]
  end

  subgraph Next["Next.js 16 app (Node runtime)"]
    Proxy["proxy.ts<br/>updateSession()"]
    Pages["App Router pages & layouts<br/>dashboard · booking · admin · auth"]
    Actions["Auth Server Actions<br/>signIn · signUp · signOut"]
    API["Route Handlers<br/>/api/consultations"]
    SSR["lib/supabase/server.ts<br/>createServerClient&lt;Database&gt; + cookies"]
  end

  subgraph Supabase["Supabase (local Docker stack or Cloud)"]
    Auth["Supabase Auth (GoTrue)<br/>/auth/v1"]
    REST["PostgREST<br/>/rest/v1"]
    PG[("PostgreSQL 17<br/>public + auth schemas")]
    Policies["RLS policies · column grants<br/>triggers · functions"]
  end

  UI -->|"HTTP + session cookies"| Proxy
  Proxy --> Pages
  Proxy --> API
  UI -->|"form actions"| Actions
  Pages --> SSR
  API --> SSR
  Actions --> SSR
  Proxy -.->|"getClaims() refresh"| Auth
  SSR -->|"getClaims() · signIn/signUp/signOut"| Auth
  SSR -->|"from()/select/insert/update with user JWT"| REST
  REST --> PG
  PG --- Policies
  Auth --> PG
```

### 2.2 Runtime responsibilities

| Component | Responsibility |
| --- | --- |
| `proxy.ts` → `lib/supabase/proxy.ts` | Runs on every non-static request. Creates a request-scoped Supabase client from request cookies with hardened `cookieOptions` (`HttpOnly`, `SameSite=Lax`, `Secure` in production), calls `auth.getClaims()`, and copies refreshed cookies plus `@supabase/ssr` cache headers onto both the downstream request and the response. Does **not** make authorization decisions. |
| `lib/supabase/server.ts`, `lib/supabase/cookies.ts` | Request-scoped server client used by Server Components, Server Actions and Route Handlers, sharing the same `cookieOptions` (`getSsrCookieOptions()`). Writes refreshed cookies via `cookies().set`; ignores write failures from Server Components (the proxy is responsible for refresh writes). Uses the `Database` generic for typed queries. |
| `lib/auth/session.ts` | Server-only Data Access Layer: `getSessionUser`, `getAuthContext` (verified claims + RLS-scoped client + profile + role, memoised per request with React `cache()`), `requireProfile` (redirect to `/login`), `requireAdmin` (redirect non-admins to `/dashboard`). |
| `lib/auth/actions.ts`, `lib/auth/origin.ts` | `"use server"` auth actions with Zod validation, friendly error mapping and redirects. `resolveSiteOrigin()` prefers `NEXT_PUBLIC_SITE_URL`, then the request `Origin`, then `http://localhost:3000`. |
| `app/auth/callback/route.ts` | PKCE code exchange (`exchangeCodeForSession`) for email confirmation links; sanitises the `next` param via `safeNextPath` (rejects control characters and re-checks the parsed URL against an internal origin) and uses the configured site origin for redirects. |
| `lib/api/http.ts`, `lib/api/rate-limit.ts` | Shared HTTP helpers: JSON envelopes + no-store headers, `readJsonBody` (requires `application/json`, 16 KB streaming cap), `jsonBodyError` (`415`/`413`/`400`), `isAllowedOrigin`, and `enforceRateLimit` calling `consume_rate_limit` (429 + `Retry-After`). |
| `app/api/consultations/route.ts` | `GET` paginated list (`limit`/`offset`, exact `total`); `POST` create booking after Origin/rate-limit/body/Zod checks. |
| `app/api/consultations/[id]/route.ts` | `PATCH` reschedule or change status with Origin/rate-limit/body checks, ownership, terminal-state and validation checks, and DB-trigger `23514` mapping. |
| `next.config.ts` | `poweredByHeader: false` and security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`; CSP + HSTS in production). |
| Server Components under `app/(app)` | Render the shell, dashboard (RPC-backed, paged), booking form defaults and admin register (paged via `range()`, SQL counts) from RLS-scoped queries. Mutations are delegated to Client Components calling the API. |
| Client Components (`components/consultations/*`, `components/auth/*`, `components/app/app-nav.tsx`) | Forms, dialogs, pending states, toasts, pagination links, mobile navigation sheet and `router.refresh()` after successful mutations. |
| Supabase Auth / PostgREST / PostgreSQL | Identity, JWT issuance and refresh, Data API, and the authoritative authorization layer (RLS, grants, triggers, RPCs, constraints). |

### 2.3 Request lifecycle

1. **Landing (`GET /`)** — the proxy refreshes any existing session, then `getSessionUser()` redirects signed-in users to `/dashboard`. Signed-out visitors see the public overview page.
2. **Protected page (`GET /dashboard`, `/consultations/new`, `/admin`)** — proxy refreshes tokens; the `(app)` layout calls `requireProfile()`; the page calls `requireProfile()`/`requireAdmin()`. Because `getAuthContext()` is wrapped in React `cache()`, the concurrent layout and page guards share one claims verification and one profile query per render. Dashboard summary cards call `student_consultation_status_counts()` (own rows only, whatever the caller's role) and admin summary cards call `consultation_status_counts()` (RLS-scoped across every visible row); dashboard rows come from `list_student_consultations()` (scoped to `auth.uid()` even for admins); the admin register pages through `range()` under the admin select policy; booking prefill filters by `user.id`.
3. **Route Handler (`/api/consultations...`)** — `requireApiContext()` verifies claims and loads the profile, returning JSON `401`/`500` instead of redirecting. `POST`/`PATCH` then check `Origin`, consume the user's rate-limit quota, validate `Content-Type` and read a body capped at 16 KB, parse with strict Zod schemas, and run the query through the user-scoped server client so PostgREST executes it as `authenticated` with RLS, grants and the future-time trigger applied.
4. **Server Action (auth)** — validates input with Zod, calls Supabase Auth, lets `@supabase/ssr` persist session cookies, then `redirect()`s. Successful actions throw Next's redirect signal outside any `try/catch`.

---

## 3. Data model

### 3.1 Entity relationship

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "trigger creates (id)"
  AUTH_USERS ||--o{ RATE_LIMIT_WINDOWS : "counters (user_id)"
  PROFILES ||--o{ CONSULTATIONS : "student_id owns"

  AUTH_USERS {
    uuid id PK
    text email
  }

  PROFILES {
    uuid id PK, FK "auth.users.id on delete cascade"
    user_role role "student | admin, default student"
    timestamptz created_at
    timestamptz updated_at
  }

  CONSULTATIONS {
    uuid id PK "default gen_random_uuid()"
    uuid student_id FK "profiles.id on delete cascade"
    text first_name "1..80 trimmed chars"
    text last_name "1..80 trimmed chars"
    text reason "1..1000 trimmed chars"
    timestamptz scheduled_at "UTC instant"
    consultation_status status "scheduled | completed | cancelled"
    timestamptz created_at
    timestamptz updated_at
  }

  RATE_LIMIT_WINDOWS {
    uuid user_id PK, FK "auth.users.id on delete cascade"
    text action PK "consultation_create | consultation_update"
    timestamptz window_start PK "hourly bucket"
    integer hits
  }
```

Enums:

- `public.user_role`: `student`, `admin`.
- `public.consultation_status`: `scheduled`, `completed`, `cancelled`.

Indexes:

- `consultations_student_schedule_idx (student_id, scheduled_at)` — student dashboard and owner updates.
- `consultations_schedule_idx (scheduled_at)` — admin register ordering.
- `consultations_student_created_idx (student_id, created_at desc)` — booking-form name prefill (`ORDER BY created_at DESC LIMIT 1`).
- `rate_limit_windows` primary key `(user_id, action, window_start)` — atomic upsert lookups and window pruning by user.

### 3.2 Triggers, functions and RPCs

| Object | Definition | Purpose |
| --- | --- | --- |
| `public.set_updated_at()` | `SECURITY INVOKER` trigger function, fixed empty `search_path`; sets `new.updated_at = pg_catalog.now()`. Execute revoked from `public`, `anon`, `authenticated`. | Attached `before update` on `profiles` and `consultations`. |
| `public.handle_new_user()` | `SECURITY DEFINER`, fixed empty `search_path`; inserts `(new.id, 'student')` into `profiles` with `on conflict do nothing`. Execute revoked from `public`, `anon`, `authenticated`. | Trigger `on_auth_user_created after insert on auth.users`. Creates every new profile as a student and ignores user/app metadata role values. |
| Migration backfill | `insert into public.profiles (id) select id from auth.users on conflict do nothing`. | Gives pre-existing Auth users a student profile when the migration is applied to a project that already has sign-ups. |
| `public.is_admin()` | `STABLE SECURITY DEFINER` SQL function, fixed empty `search_path`; returns `exists(select 1 from profiles where id = auth.uid() and role = 'admin')`. Execute revoked from `public`/`anon`/`authenticated`, then granted to `authenticated`. | Used only by the admin `SELECT` RLS policy. Reads `profiles` without recursing through profiles' RLS. Answers a boolean about the caller and cannot mutate data. |
| `public.enforce_future_consultation()` | `SECURITY INVOKER` trigger function, fixed empty `search_path`; raises `23514` with message "Choose a date and time in the future." when `auth.uid()` is present and `new.scheduled_at <= now()`. Execute revoked from all client roles. | Trigger `consultations_enforce_future` (`before insert or update of scheduled_at`): enforces the future-time rule even for direct PostgREST writes, while trusted owner/service writes (seed, fixtures) have no `auth.uid()` and remain unrestricted. Status-only updates do not fire it. |
| `public.consultation_status_counts()` | `STABLE` SQL function (security invoker → RLS applies), fixed empty `search_path`; returns one row `(total, scheduled, completed, cancelled)` using `count(*) filter (...)`. Execute granted to `authenticated` only. | Admin register summary cards: counts every row visible under RLS (all consultations for an admin, own rows for a student) in one SQL aggregate, accurate regardless of page size or the 1,000-row PostgREST cap. |
| `public.student_consultation_status_counts()` | `STABLE` SQL function (security invoker), fixed empty `search_path`; same four `count(*) filter (...)` aggregates with `where student_id = auth.uid()`. Execute granted to `authenticated` only. | Student dashboard summary cards for every role. Because the filter is explicit, an admin visiting their personal dashboard sees counts for their own bookings only — consistent with the `list_student_consultations()` list beside it rather than system-wide totals. Returns one zeroed row when the caller has no bookings. |
| `public.list_student_consultations(p_limit, p_offset)` | `STABLE` SQL function (security invoker → RLS applies), fixed empty `search_path`; `where student_id = auth.uid()`, ordered scheduled-first (soonest first) then history (most recent first) with `id` tiebreak, limit clamped 0–100, offset ≥ 0. Execute granted to `authenticated` only. | Paged student dashboard rows with ordering done in SQL so pagination never splits a client-side sort. The explicit `auth.uid()` filter keeps admins' dashboards to their own rows even though RLS lets them read everything. |
| `public.consume_rate_limit(p_action)` | `VOLATILE SECURITY DEFINER` PL/pgSQL function, fixed empty `search_path`; looks up hard-coded limits (`consultation_create` → 30, `consultation_update` → 120 per hourly window), atomically upserts the caller's `(user_id, action, window_start)` counter, prunes that user's windows older than 2 hours and returns `hits <= limit`. Unknown actions and anonymous callers return `false`. Execute granted to `authenticated` only. | Shared, multi-instance-safe per-user API rate limiting for `POST`/`PATCH /api/consultations`; clients cannot read or write `rate_limit_windows` directly. |

### 3.3 Seed data (`supabase/seed.sql`, local only)

The seed creates three login-capable demo users in the local Auth schema using a temporary `pg_temp.seed_auth_user` helper (bcrypt hash via `extensions.crypt`, confirmed email, matching `auth.identities` row):

- Mia Chen (`mia.chen@example.com`) — student.
- Leo Williams (`leo.williams@example.com`) — student.
- Admin (`admin@contour.example`) — profile promoted with a direct trusted `update public.profiles set role = 'admin'`.

Trigger `on_auth_user_created` creates all three profiles as students; the explicit promotion runs afterwards. Six sample consultations cover all three statuses across the two students (Mia: two scheduled, one completed; Leo: one scheduled, one cancelled, one completed), with dates relative to `now()` so a local demo always has upcoming and historical bookings. The seed is never referenced by the migration and must not be run on hosted/shared databases.

---

## 4. Roles, privileges and Row Level Security

### 4.1 Role definition

- The authoritative role is `public.profiles.role`, an enum defaulting to `student`.
- Authentication identity comes from Supabase Auth (`auth.users`); authorization joins it to `profiles`.
- No client role can insert, update or delete `profiles`. Profiles are created only by the `handle_new_user` trigger or trusted SQL backfill; promotion/demotion is a SQL-editor/seed operation.
- The role is read from the database on each request (`getAuthContext()`), so a promotion or demotion takes effect on the next request without refreshing JWTs or editing cookies.

### 4.2 Table privileges (PostgreSQL grants)

| Table | `anon` / `public` | `authenticated` | Notes |
| --- | --- | --- | --- |
| `profiles` | None | `SELECT` | RLS narrows reads to the caller's own row. No `INSERT`, `UPDATE`, `DELETE` grants. |
| `consultations` | None | `SELECT` | RLS scopes rows (own rows, or all rows for admins). |
| `consultations` | None | `INSERT (student_id, first_name, last_name, reason, scheduled_at)` | `id`, `status`, `created_at`, `updated_at` cannot be supplied by clients; they come from column defaults. |
| `consultations` | None | `UPDATE (scheduled_at, status)` | Owner, names, reason and timestamps are immutable from clients. No table-wide `UPDATE` grant. |
| `consultations` | None | No `DELETE` privilege | Cancellation is a status change; no hard deletes exist. |
| `rate_limit_windows` | None | None | RLS is enabled with no policies and no client grants. Only the `security definer` function `consume_rate_limit()` reads or writes it. |

The migrations use `revoke all ... from public, anon, authenticated` before granting the above, overriding Supabase's default auto-exposure privileges for new public tables. Client RPC execute privileges are also explicit: `consultation_status_counts()`, `student_consultation_status_counts()`, `list_student_consultations(integer, integer)` and `consume_rate_limit(text)` are granted to `authenticated` only (never `anon`/`public`); `enforce_future_consultation()` (trigger function) is revoked from all client roles. `service_role` and the database owner retain their platform privileges; neither is used by the application runtime.

### 4.3 RLS policies on `public.consultations`

| Policy | Command | Applies to | Expression | Effect |
| --- | --- | --- | --- | --- |
| `Students can read their own consultations` | `SELECT` | `authenticated` | `student_id = (select auth.uid())` | Students read only their bookings. |
| `Admins can read all consultations` | `SELECT` | `authenticated` | `public.is_admin()` | Admins read every booking. Permissive policies OR together with the student policy. |
| `Students can create their own consultations` | `INSERT` | `authenticated` | `WITH CHECK (student_id = (select auth.uid()) AND status = 'scheduled')` | A client can only book for itself and the row must be scheduled. Together with column grants/defaults, a client cannot forge owner or status. |
| `Students can update their own active consultations` | `UPDATE` | `authenticated` | `USING (student_id = (select auth.uid()) AND status <> 'cancelled') WITH CHECK (student_id = (select auth.uid()))` | The owner can update an active row; a cancelled row no longer satisfies `USING`, so `cancelled` is terminal even through direct PostgREST calls. |
| — | `DELETE` | — | No policy and no grant | Deletes are impossible for `authenticated`. |

**Policies on `public.profiles`:**

| Policy | Command | Applies to | Expression | Effect |
| --- | --- | --- | --- | --- |
| `Users can read their own profile` | `SELECT` | `authenticated` | `id = (select auth.uid())` | A signed-in user reads only their own role row. |

**`public.rate_limit_windows`:** RLS is enabled with **no policies** and no grants to `anon`/`authenticated`/`public`, so direct client reads, inserts, updates and deletes are denied (`42501`). The table is reached only through `consume_rate_limit()` (`security definer`, `search_path = ''`, execute granted to `authenticated` only), which whitelists `p_action`, keys every counter to `auth.uid()` and therefore cannot be used to read another user's state or to mutate anything except the caller's own counters.

**RPC functions and RLS:** `consultation_status_counts()`, `student_consultation_status_counts()` and `list_student_consultations()` are `security invoker` functions, so the caller's RLS policies on `consultations` still apply inside them. `list_student_consultations()` and `student_consultation_status_counts()` additionally filter `student_id = auth.uid()` so the student dashboard (list and summary cards) never exposes an admin's broader visibility. `enforce_future_consultation()` is a trigger function whose execute privilege is revoked (triggers do not check runtime execute grants).

There is deliberately **no admin write policy anywhere**. An admin's `UPDATE` against another student's consultation affects zero rows (and the API also pre-checks ownership and returns `403` before attempting a write). Admins retain the ability to use the student dashboard for their own bookings, because the owner update policy applies to their own active rows.

### 4.4 Authorization layers

Authorization is intentionally redundant at the application boundary, with the database as the final authority:

1. **Proxy** — session refresh only; never trusted for access control.
2. **Page guards** — the `(app)` layout calls `requireProfile()` to redirect signed-out visitors, and the `/admin` page calls `requireAdmin()` directly to redirect non-admins to `/dashboard`. There is no separate admin layout: layouts can render concurrently with pages, so the page-level check is the real gate. `getAuthContext()` is memoised with React `cache()` so the layout and page guards share one claims verification and one profile query per render.
3. **Route Handler guard** — `requireApiContext()` returns `401` for missing/invalid sessions and loads the verified profile.
4. **Route Handler request and business checks** — same-origin `Origin` check when an `Origin` header is present (`403`), JSON `Content-Type` requirement (`415`), streaming 16 KB body cap (`413`), per-user rate limit through `consume_rate_limit` (`429` + `Retry-After`), ownership check (`403` for an admin targeting someone else, `404` for rows hidden by RLS), terminal-cancelled check (`409`), strict Zod validation (`422`), no client-supplied owner.
5. **Database RLS + column grants + constraints + triggers + RPC grants** — enforced even if someone calls PostgREST directly with the public key and a user's JWT; includes the future-time trigger and terminal-cancellation policy.
6. **Transport and session hardening** — `HttpOnly`/`SameSite=Lax`/`Secure` session cookies and security headers (`CSP`/`HSTS` in production, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, no `X-Powered-By`).

### 4.5 Threat / abuse cases and controls

| Scenario | Control |
| --- | --- |
| Student changes `student_id` to book for someone else | Insert policy `student_id = auth.uid()`; `student_id` is not in the client `INSERT`/`UPDATE` grant lists and validation strips unknown fields. |
| Student forges `status = 'completed'` or `cancelled` while booking | `status` is not an insertable column; default is `scheduled`; RLS insert policy also requires `scheduled`. |
| Student edits another student's names/reason or changes owner after booking | Column-level `UPDATE` grant covers only `scheduled_at` and `status`; owner/names/reason cannot be written by clients. |
| Student updates another student's booking by ID | RLS update policy requires ownership; API returns `404` (row not visible). |
| Student reopens or edits a cancelled booking | Update policy `USING ... status <> 'cancelled'`; API returns `409`. No delete exists. |
| Student books or reschedules into the past via direct PostgREST | API rejects with `422`; the `consultations_enforce_future` trigger raises `23514` whenever a JWT subject is present. Trusted owner/service writes (seed, fixtures) have no `auth.uid()` and remain allowed. |
| Student self-promotes to admin via profile update, signup metadata or API | No `UPDATE`/`INSERT` grant on profiles; signup trigger ignores metadata and hard-codes `student`; no role API exists. |
| Admin edits/cancels a student's booking | No admin insert/update/delete policy; API pre-check returns `403` for non-owned rows; UI has no controls. The admin register reads through the admin select policy only. |
| Authenticated script spams creates/updates | `consume_rate_limit()` enforces per-user hourly windows (30 creates, 120 updates) atomically across server instances, called before any DB work in `POST`/`PATCH`; the counter table has no client grants. |
| Cross-site form or non-JSON mutation attempt | Session cookies are `SameSite=Lax` + `HttpOnly` (not attached to cross-site POSTs, unreadable from JS); API requires `Content-Type: application/json` and a same-origin `Origin` when present, rejecting HTML-form and `text/plain` tricks before parsing; strict Zod schemas. |
| Oversized or unbounded request bodies | 16 KB limit checked from `Content-Length` and while streaming (chunked bodies included); the reader is cancelled on overflow and the route returns `413`; Zod length limits are a second cap. |
| XSS stealing session tokens or loading hostile resources | `HttpOnly` + `Secure` cookies prevent JS token access; production CSP restricts script/style/img/font/connect sources, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`; React escapes displayed text. |
| Clickjacking, MIME sniffing, referrer leakage, protocol downgrade | `X-Frame-Options: DENY` (+ `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and HSTS in production; `X-Powered-By` disabled. |
| Unauthenticated access to data or APIs | `anon` has no table privileges or RPC execute grants; page guards redirect to `/login`; Route Handlers return JSON `401`; `is_admin()` is not executable by `anon`. |
| JWT/session forgery | `auth.getClaims()` verifies the access token (local JWKS or Auth server) rather than trusting decoded cookies; cookies are SSR-managed with `HttpOnly`, `SameSite=Lax` and `Secure` in production; refreshed responses carry no-store cache headers. |
| Open redirect via `?next=` | `safeNextPath()` only allows single-slash-relative paths, rejecting `//host`, backslashes, absolute URLs and control characters (tabs/newlines that URL parsing would strip into `//host`), then re-parses against an internal origin, requires that origin, and rejects normalised pathnames that become protocol-relative (dot-segment inputs like `/.//evil.example` or `/%2e%2e//evil.example`). |
| SQL injection | All app queries use `supabase-js`/PostgREST filters and parameters or typed RPC calls; Zod refines path/query params before use; API accepts no free-form SQL/filter strings. |
| CDN/proxy caching a private response or refreshed session | Every API response includes `Cache-Control: private, no-store, max-age=0` and `Vary: Cookie`; the proxy forwards `@supabase/ssr`'s cache headers on token refresh; auth pages are dynamic. |
| Lists growing past PostgREST's 1,000-row cap or counting only a fetched page | Dashboard and admin register page rows in SQL (20/page); `GET /api/consultations` supports validated `limit` (max 100) and `offset` with exact `total`/`hasMore` (and converts PostgREST 416 past-the-end offsets into an empty page with the real total); summary counts come from `student_consultation_status_counts()` (dashboard, own rows) and `consultation_status_counts()` (admin register, RLS-scoped). |

---

## 5. Consultation lifecycle

### 5.1 State machine

```mermaid
stateDiagram-v2
  [*] --> scheduled: POST /api/consultations
  scheduled --> completed: PATCH { status: "completed" }
  completed --> scheduled: PATCH { status: "scheduled" } (mark incomplete)
  completed --> scheduled: PATCH { scheduledAt } (reschedule reopens)
  scheduled --> scheduled: PATCH { scheduledAt } (reschedule)
  scheduled --> cancelled: PATCH { status: "cancelled" }
  completed --> cancelled: PATCH { status: "cancelled" }
  cancelled --> [*]: terminal · kept as history · immutable
```

Rules enforced across UI, API and database:

- **Reschedule** accepts a future ISO instant and sets `status = 'scheduled'` atomically. It is allowed for `scheduled` and `completed` rows. Both the API (422) and the database trigger (23514, mapped to the same `scheduledAt` field error) reject past or exactly-now times.
- **Complete / incomplete** toggles `scheduled` ↔ `completed`. Setting `scheduled` on a completed row is "mark incomplete". Status-only updates do not fire the future-time trigger, so a past-dated historical row can still be toggled.
- **Cancel** transitions any non-cancelled row to `cancelled`. The student UI asks for confirmation; the admin UI has no cancel action.
- **Cancelled is terminal.** The API returns `409 conflict` with a plain message; the UI hides all actions and shows an explanatory note; RLS refuses updates so direct PostgREST calls have no effect.
- **No deletes.** Historical records remain visible to students and in the admin register.

### 5.2 Dates and timezones

- PostgreSQL stores `scheduled_at` as `timestamptz`; Supabase returns UTC ISO strings.
- Browser `<input type="datetime-local">` values have no timezone. `toDateTimeLocalValue()` formats the current instant into the browser's local `YYYY-MM-DDTHH:mm`; `dateTimeLocalToIso()` parses the chosen local value with `new Date(value)` (browser local timezone) and converts it to a UTC ISO instant. The API only accepts ISO instants with an explicit timezone (`z.iso.datetime({ offset: true })`).
- API create/reschedule require the instant to be strictly after the server's `Date.now()`; the client checks the same before sending for immediate feedback. The `consultations_enforce_future` trigger enforces the same rule at the database boundary for any write carrying `auth.uid()`; trusted owner/service writes (seed, fixtures) have no JWT subject and can still create historical records.
- Display uses `Intl.DateTimeFormat` with the viewer's locale/timezone. Because a Server Component and the browser can be in different timezones, `<LocalDateTime>` / `<LocalDateBadge>` render a deterministic `en-US`/UTC fallback during SSR and the hydration render, explicitly labelled **UTC** (so non-hydrated/no-JS readers never see an unlabelled time in the wrong zone), then use `useSyncExternalStore` to detect hydration and re-render with the browser's timezone. This avoids hydration mismatches without `suppressHydrationWarning` and guarantees the displayed time is the viewer's local time after hydration. Reschedule dialogs compute their initial value in the browser.
- The future-time rule is not a table `CHECK` because `now()` is not immutable; it lives in a `BEFORE INSERT OR UPDATE OF scheduled_at` trigger, so historical rows remain valid while authenticated writes must use future instants.

---

## 6. API contract

### 6.1 Conventions

- Base path: `/api/consultations`.
- JSON request/response. Mutations (`POST`, `PATCH`) must declare `Content-Type: application/json` (`415 unsupported_media_type` otherwise) and are capped at 16 KB (`413 payload_too_large`), checked from `Content-Length` and while streaming; malformed JSON → `400`.
- Auth: Supabase session cookies (`@supabase/ssr`, `HttpOnly` + `SameSite=Lax`, `Secure` in production). `getClaims()` verifies the JWT; no custom bearer token format.
- All responses include `Cache-Control: private, no-store, max-age=0` and `Vary: Cookie`.
- Mutations check `Origin` when the header is present: a request whose `Origin` host does not match the request host (`X-Forwarded-Host`/`Host`/URL, with https enforcement when the request is/proxies as https) → `403 forbidden`. Requests without an `Origin` header (curl, server-to-server) are allowed because cookies are `SameSite=Lax`.
- Per-user rate limit before DB work: `POST` consumes `consultation_create` (30 per hourly window), `PATCH` consumes `consultation_update` (120 per hourly window) via `consume_rate_limit()`; exhausted → `429 rate_limited` with `Retry-After: 300`. An RPC failure is logged and fails open (writes still guarded by RLS/grants/constraints).
- Error mapping: malformed/missing session → `401`; invalid JSON syntax → `400`; schema/business validation → `422` with `fieldErrors`; hidden/nonexistent row → `404`; admin writing another student's row (or cross-origin) → `403`; terminal state conflict → `409`; unexpected server/PostgREST failures are logged server-side and returned as a generic `500`. Database errors are never returned raw to the client.

### 6.2 Endpoints

#### `GET /api/consultations?limit=&offset=`

- **Caller:** any authenticated user.
- **Query parameters** (validated by Zod; invalid → `422` with `fieldErrors.limit`/`offset`): `limit` 1–100 (default 50), `offset` 0–100,000 (default 0).
- **Query:** `from("consultations").select("*", { count: "exact" }).order("scheduled_at", { ascending: true }).order("id", { ascending: true }).range(offset, offset + limit - 1)` through the RLS-scoped client.
  If the requested `offset` is at or past the end of the result set, PostgREST answers `416` (`PGRST103`); the route converts that into a normal `200` empty page with the real `total` from a count-only query (`hasMore: false`) instead of a `500`. Empty `limit=`/`offset=` values are treated as absent (defaults apply); other out-of-range or non-integer values return `422`.
- **Result:** `{ data: Consultation[], pagination: { limit, offset, total, hasMore } }`. `total` is the exact count of all rows visible to the caller (own rows for a student, every row for an admin — the admin select policy is additive to the own-row policy); `hasMore` is `offset + data.length < total`. Lists never silently truncate at PostgREST's 1,000-row cap.

#### `POST /api/consultations`

- **Caller:** any authenticated user (student or admin booking for themselves).
- **Processing order:** auth (`401`) → Origin (`403`) → rate limit (`429`) → JSON content type (`415`), body size (`413`), JSON syntax (`400`) → Zod schema (`422`) → future check (`422`) → insert (`201`).
- **Body:** strict object:

  | Field | Type | Rules |
  | --- | --- | --- |
  | `firstName` | string | trimmed, 1–80 characters. |
  | `lastName` | string | trimmed, 1–80 characters. |
  | `reason` | string | trimmed, 1–1000 characters. |
  | `scheduledAt` | string | ISO-8601 datetime with `Z`/offset; normalised to UTC ISO; must be strictly in the future. |

- **Unknown fields are rejected** (`z.object(...).strict()`), so attempts to send `studentId`, `status` or database column names fail with `422`.
- **Insert:** `{ student_id: user.id, first_name, last_name, reason, scheduled_at }`; `.select("*").single()`.
- **Result:** `201` with `{ data: Consultation }`; inserted row has server-default `id`, `status: "scheduled"`, `created_at`, `updated_at`.
- **Database error mapping:** Postgres check violations (`23514`) → `422`; when the message comes from the future-time trigger, the response carries `fieldErrors.scheduledAt`; other check violations return a generic `422` validation message.

#### `PATCH /api/consultations/:id`

- **Caller:** the student who owns the row. Admins can call it only for their own bookings; for another student's row they get `403`.
- **Path param:** UUID validated by `idParamSchema`; malformed IDs return `404` before hitting Postgres (preventing cast errors).
- **Body:** strict object accepting **exactly one** of:

  | Shape | Meaning |
  | --- | --- |
  | `{ "scheduledAt": "<ISO instant>" }` | Reschedule. Must be in the future (API + DB trigger). Sets `scheduled_at` and `status = "scheduled"`. |
  | `{ "status": "completed" }` | Mark complete. |
  | `{ "status": "scheduled" }` | Mark incomplete / reopen. |
  | `{ "status": "cancelled" }` | Cancel. Terminal. |

- **Processing order:**
  1. Auth (`401`), Origin (`403`), rate limit (`429`), UUID (`404`), content type (`415`), size (`413`), JSON syntax (`400`), Zod schema (`422`), future check for reschedules (`422`).
  2. Read `id, student_id, status` through RLS. Missing → `404`; `student_id !== user.id` → `403` (covers admins viewing all rows); `status === "cancelled"` → `409`.
  3. `update(...)` with `.eq("id", id).eq("student_id", user.id).neq("status", "cancelled")` and `.select("*").maybeSingle()`. A zero-row result caused by a race → `409`. A `23514` check violation (future trigger) → `422` with `fieldErrors.scheduledAt` (or generic validation message for other checks); `42501`/other errors → `500` with server logging.
- **Supabase query order:** `.update(...)` sends a `PATCH` with `Prefer: return=representation`; `updated_at` is bumped by the database trigger.
- **Result:** `200` with `{ data: Consultation }` containing the updated row.

### 6.3 Why this split for reads

The dashboard, booking prefill and admin register are Server Components that query Supabase directly during the request. This avoids a server-to-self HTTP fetch, keeps initial HTML complete and lets the same server client enforce RLS. Summary cards use SQL aggregates (`student_consultation_status_counts()` for the own-rows dashboard, `consultation_status_counts()` for the RLS-scoped admin register) and rows are paged in SQL (`list_student_consultations()` on the dashboard, `range()` on the admin register), so the pages never fetch an unbounded list or derive totals from a truncated one. `GET /api/consultations` exposes the same read surface, paginated with `limit`/`offset`, for API consumers and automated checks; it is intentionally RLS-shaped (student = own, admin = all).

---

## 7. Frontend architecture

### 7.1 Routes

| Route | Access | Rendering | Notes |
| --- | --- | --- | --- |
| `/` | Public; redirects signed-in users to `/dashboard` | Server Component | Landing page (student-first hero, two student steps plus an admin capability card, single-column closing CTA, footer with official Contour links) with a live HTML preview of the dashboard and official logo artwork. |
| `/login` | Signed-out; signed-in users redirect to `/dashboard` | Server Component + `LoginForm` client | Server Action `signInAction` via `useActionState`. |
| `/signup` | Signed-out; signed-in users redirect to `/dashboard` | Server Component + `SignupForm` client | Handles both immediate-session signup (local) and email-confirmation-required signup (`?status=check-email` panel). |
| `/auth/callback` | Public (email link) | Route Handler | PKCE `code` → session; redirects to sanitised `next` (default `/dashboard`) on the configured site origin (`NEXT_PUBLIC_SITE_URL`) or request origin. |
| `/dashboard` | Authenticated | Server Component shell + client action controls | `list_student_consultations()` RPC (own rows only, 20 per page, `?page=`), `student_consultation_status_counts()` summary (own rows only even for admins), pagination links, empty/out-of-range states; cards call API and `router.refresh()`. |
| `/consultations/new` | Authenticated | Server Component + `BookingForm` client | Prefills first/last name from the caller's latest booking (filtered by `student_id`, backed by `(student_id, created_at desc)` index), client + server validation, redirects to `/dashboard` on success. |
| `/admin` | Admin only | Server Component page | Calls `requireAdmin()`; read-only register paged 20 per page with `range()` + exact count, SQL aggregate summary cards, pagination links; non-admins redirected to `/dashboard`. |
| `/api/consultations`, `/api/consultations/[id]` | Authenticated via cookies | Route Handlers | See API contract (paginated GET; Origin/rate-limit/content-type/body-cap hardened POST/PATCH). |

### 7.2 Server/Client boundary

- **Default to Server Components.** Layout, pages, summaries, table markup and static content do not ship client JS beyond the interactive shells.
- **Client Components only where interaction requires state:** auth forms, mobile navigation sheet (`AppNav`), booking form, and `ConsultationCard` (dialogs, pending states, toasts). `LocalDateTime`/`LocalDateBadge` are tiny client components that render a deterministic UTC value explicitly labelled "UTC" during SSR/hydration and switch to the browser's locale/timezone once hydrated (`useSyncExternalStore`). `PaginationNav` and `StatusBadge` are server-rendered.
- **Mutations:** client forms and card actions call the typed fetch wrapper in `lib/consultations/client.ts` (same-origin credentials, JSON). On success they show a Sonner toast and call `router.refresh()` so Server Components re-run their RLS-scoped/RPC queries and refresh cards, SQL summary counts and pagination. On failure, field errors render under their fields and the first invalid field receives focus; general failures appear in a `role="alert"` block or a toast. Dialog actions distinguish `conflict`/`not_found` (close, toast, refresh) from field errors (stay open, show message).
- **Pagination:** dashboard and admin registers read `?page=` (parsed/clamped by `parsePageParam`, 20 rows per page) and render `PaginationNav` with Previous/Next links, "Showing X–Y of Z" and "Page p of n". `?page=` past the end shows a friendly out-of-range panel linking back to the last page instead of an error. Mutation handlers do not need to know about paging because `router.refresh()` re-renders the same `?page=`.
- **Auth mutations:** Server Actions with `useActionState`; controlled inputs preserve typed values when an action returns an error state. Buttons show spinner + pending text and disable while pending.
- **`proxy.ts`:** Next 16's renamed middleware; matcher skips `_next/static`, `_next/image` and static image files (including the `app/icon.svg` favicon). Every page, auth route and Route Handler passes through session refresh.

### 7.3 Design system

The visual language, tokens, component catalogue, page patterns, UX writing, accessibility, motion and responsive rules are owned by [`DESIGN.md`](../DESIGN.md). In brief:

- **Foundation:** shadcn/ui (`radix-nova`) primitives in `components/ui`, Tailwind CSS v4 tokens in `app/globals.css`, Manrope via `next/font`, and Contour's cream/navy/lime/blue palette across three surfaces: public landing, authentication pages and the workspace.
- **Components:** `components/ui/button.tsx` is the only restyled shadcn primitive (pill shape, sizes, variants, lime primary, brand focus ring); other generated UI primitives keep their shadcn structure with tokenized classes, and app-owned shared primitives such as `external-link.tsx` live alongside them. Feature components (`components/consultations`, `components/auth`, `components/app`, `components/brand`) compose those primitives and do not introduce a second design system.
- **Page structure:** the landing page is a compact product overview with a live HTML dashboard preview rather than stock imagery; auth pages use a split brand-panel/form composition; the workspace uses a 272px sidebar shell above `lg` and a top bar with a Sheet menu below.
- **Branding:** the official Contour horizontal logo (navy on light grounds, cream on navy) and mark are bundled locally as vector components in `components/brand/logo.tsx`; `app/icon.svg` uses the official mark. Source URLs and usage rules live in `components/brand/logo.tsx` and `DESIGN.md`; the production CDN is never hot-linked, so CSP stays self-only. "Contour Learning Hub" is the product name in copy and is not added to the logo lockup. The landing page links to the official Contour Education website from the header and footer.

For the exact tokens, state rules, copy strings, accessibility requirements, responsive transitions, checklist and known deviations, use [`DESIGN.md`](../DESIGN.md).

---

## 8. Security analysis

### 8.1 Session and auth flows

- **Password sign-in/sign-up** run server-side via Supabase Auth. `@supabase/ssr` stores the session in cookies through `getAll`/`setAll`.
- **Cookie hardening:** `@supabase/ssr`'s defaults are `SameSite=Lax`, `httpOnly: false` and no `Secure` flag (because browser clients often read the session). This app has no browser-side Supabase client, so `lib/supabase/cookies.ts` (`getSsrCookieOptions()`) overrides these for both the server client and the proxy: `HttpOnly: true`, `SameSite=Lax`, `Secure` when `NODE_ENV === "production"`, `Path=/`. JavaScript can no longer read session tokens, and cookies are HTTPS-only in production.
- **Token verification:** `getClaims()` decodes the JWT, checks expiry, verifies asymmetric signatures locally via JWKS, and for symmetric keys calls Auth's `getUser()` (network) before trusting claims. `getSession()` is never used for authorization. `getAuthContext()` is memoised with React `cache()` so layout and page guards share one verification and profile query per render.
- **Proxy refresh:** `lib/supabase/proxy.ts` creates a request-scoped client with the hardened cookie options, calls `getClaims()` immediately (no other work between client creation and the call, avoiding competing refresh-token rotations), mutates the request cookies and copies refreshed cookies + cache headers onto one returned `NextResponse`. `setAll` forwards cache headers from `@supabase/ssr` to prevent shared caches serving a refreshed session cookie to another user.
- **Server Components** call `cookies().set` only opportunistically and swallow the error when Next forbids cookie writes outside actions/route handlers; the proxy is the reliable refresh path.
- **Email-confirmation origin:** `signUpAction` builds `emailRedirectTo` from `resolveSiteOrigin()` — `NEXT_PUBLIC_SITE_URL` when configured, otherwise the request `Origin` header, otherwise `http://localhost:3000`. Supabase Auth's redirect allowlist is a second gate on the final redirect.
- **Auth callback hardening:** `/auth/callback` builds redirects on the configured site origin (else the request origin). `safeNextPath` rejects non-single-slash-relative paths, backslashes, control characters (tabs/newlines/CR that URL parsing would strip into a protocol-relative URL), parses the path against an internal origin, requires that origin, and rejects a normalised pathname that starts with `//` (dot-segment inputs like `/.//evil.example`, `/a/..//evil.example` or `/%2e%2e//evil.example` resolve to `//evil.example`), returning only `pathname + search + hash`. Missing/invalid code or failed exchange → `/login?error=confirmation` with a generic message.
- **Sign-out** is a Server Action; `supabase.auth.signOut()` clears cookies and redirects to `/`. If the Auth server sign-out fails, the action falls back to a local-scope sign-out so stale cookies are not left behind.

### 8.2 Authorization

- No page or API relies on the proxy for authz. The `(app)` layout calls `requireProfile()`; the `/admin` page calls `requireAdmin()`; API handlers call `requireApiContext()`. Each reads claims and loads the profile from the database per request (cached within the request via React `cache()`).
- Client-supplied ownership fields are never trusted: `POST` takes `student_id` from the verified user; `PATCH` scopes both read and write by the session user and re-verifies ownership/state.
- State-changing API requests pass through Origin (when present), per-user rate limit (`consume_rate_limit`), JSON content-type and 16 KB body-size checks before validation or database work (Section 6.1).
- RLS, column grants, triggers and RPC grants enforce the same rules at the database boundary (Section 4), so bypassing the Next.js API and calling PostgREST directly with a user's JWT does not grant cross-tenant, role, column, past-time or terminal-state writes.
- There is no server-side admin client; only the publishable key and per-request user cookies are used at runtime.
- Secrets: only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are required, plus the optional public `NEXT_PUBLIC_SITE_URL`. A service-role/secret key is not used or documented as an app env var. `.env*` is gitignored except `.env.example`; `.env.local` is never committed.

### 8.3 CSRF and browser boundaries

- Session cookies are `SameSite=Lax`, `HttpOnly` (JavaScript cannot read them) and `Secure` in production, so cross-site requests neither carry the session nor can XSS exfiltrate it trivially.
- API mutations reject non-`application/json` requests (`415`), cap bodies at 16 KB (`413`), and reject an `Origin` header whose host does not match the request host (`403`; `X-Forwarded-Host`/`X-Forwarded-Proto`/`Host`/URL are honoured, and https is enforced when the request or proxy reports https). Requests without an `Origin` header (curl, server-to-server) are allowed. This blocks cross-site HTML form posts (including `text/plain` enctype tricks) before parsing.
- Server Actions (sign in/up/out) have Next.js's built-in Origin/Host checks.
- `next.config.ts` applies security headers to every route: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera/microphone/geolocation/payment/usb disabled), and in production `Content-Security-Policy` (`default-src 'self'`; `script-src 'self' 'unsafe-inline'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob:`; `font-src 'self' data:`; `connect-src 'self'`; `frame-ancestors 'none'`; `base-uri 'self'`; `form-action 'self'`; `object-src 'none'`) and `Strict-Transport-Security: max-age=63072000; includeSubDomains`. `poweredByHeader` is disabled. `'unsafe-inline'` is required for Next's inline RSC bootstrap scripts and React inline styles with a static header CSP. Zod 4 is configured jitless (`z.config({ jitless: true })` in `lib/consultations/validation.ts`) because its JIT parser probes `new Function()`, which strict `script-src` CSP reports as a violation even though Zod catches the error and falls back.
- CORS is not enabled on the Route Handlers, and `next.config.ts` sets no wildcard image domains or remote patterns; the app ships local SVG icons only.

### 8.4 Logging and error handling

- Server logs record generic operation + Supabase error code/message for failed queries, auth operations and rate-limit RPC failures; passwords, tokens and full sessions are never logged.
- Auth errors return friendly, mapped messages. API errors return stable codes/messages without raw Postgres/PostgREST details (including `23514` check violations, which map to `422` field errors).
- `app/(app)/error.tsx` provides a reset action for unexpected render/data failures with a generic user-facing message (no infrastructure detail); `app/not-found.tsx` handles unknown routes.

### 8.5 Known limitations

- **Auth rate limiting / CAPTCHA:** API writes are rate-limited per user through `consume_rate_limit()` (30 creates and 120 updates per fixed hourly window). Sign-in/sign-up rely on Supabase Auth's built-in rate limits, and no CAPTCHA is configured. Fixed hourly windows are coarse (a user can burst up to the full allowance inside one window); sliding windows or token buckets would be the next step.
- **Rate-limit fail-open:** if the `consume_rate_limit` RPC errors (e.g. migration missing or transient outage), the request proceeds with a logged error; RLS, grants and constraints still guard the write.
- **No anti-CSRF token on API Route Handlers:** reliance is on `SameSite=Lax` + `HttpOnly` cookies, `Content-Type: application/json` enforcement, same-origin `Origin` checking when the header is present, and strict Zod schemas. Server Actions use Next.js's built-in Origin/Host checks.
- **Static-header CSP keeps `'unsafe-inline'`** for Next.js inline RSC bootstrap scripts and React style attributes; a nonce-based CSP would require nonce plumbing through the proxy.
- **Offset pagination:** deep offsets (`offset` capped at 100,000) become slower on large tables; keyset pagination, filters and search are not implemented.
- **Local seed writes Auth internals** — local only, not part of migrations/runtime.
- **Remaining business rules not in DB:** the future-time rule is now enforced by the `consultations_enforce_future` trigger as well as the API, but cross-consultation constraints such as double-booking, availability windows or maximum active bookings are not modelled.
- **No audit trail** beyond `created_at`/`updated_at`; no record of who cancelled or status history.

---

## 9. Architecture decisions (ADRs)

### ADR-001 — Use Supabase Auth; do not add Better Auth

- **Decision:** Authentication is Supabase Auth with `@supabase/ssr` and `@supabase/supabase-js`.
- **Context:** The brief lists `supabase-ssr`, Postgres and the official `with-supabase` starter, and explicitly permits that template's auth actions. Better Auth was considered as a bonus library.
- **Rationale:** `@supabase/ssr` is built for Supabase Auth cookies. With Better Auth, auth would be detached from Supabase: PostgREST requests would not carry Supabase-verified user JWTs unless a custom JWT/JWKS bridge were added, leaving RLS without `auth.uid()` or forcing direct Postgres access. That adds integration risk without helping any deliverable.
- **Consequences:** `supabase-ssr` does its intended job; RLS works end-to-end; auth flows match the template pattern the brief allows. Swapping to Better Auth later would mean replacing the auth provider and reworking the RLS context, not a drop-in change.

### ADR-002 — No Drizzle ORM; SQL migrations + generated TypeScript types

- **Decision:** Use `supabase-js` for data access (tables and typed RPCs), SQL migrations for schema, and CLI-generated TypeScript types (`lib/supabase/database.types.ts`, regenerated with `pnpm db:types`).
- **Rationale:** Drizzle uses a direct Postgres connection and bypasses PostgREST/RLS unless JWT/role context is recreated manually inside every transaction. Running Drizzle alongside `supabase-js` would create two access paths with different security semantics. RLS policies, triggers, functions and security-definer RPCs are SQL anyway; the schema is compact (three tables, two enums, five functions).
- **Consequences:** One data path and one authorization model; Supabase CLI migrations are executable artifacts; TypeScript stays typed via the `Database` generic. If the domain grew complex enough to need an ORM, Drizzle could be introduced on a separate trusted server path with its own RLS-aware context, not mixed into the client-facing path.

### ADR-003 — REST Route Handlers for consultations; Server Actions only for auth

- **Decision:** Booking, marking complete/incomplete, rescheduling and cancelling use `app/api/consultations/**` Route Handlers with JSON and a consistent error envelope. Sign in/up/out remain Server Actions.
- **Rationale:** The brief prefers APIs over Server Actions and allows template auth actions. A REST surface makes behaviour testable with curl/browser fetch, gives clear status codes (notably `403` vs `404` vs `409` vs `413`/`415`/`429`), and avoids duplicating validation across actions.
- **Consequences:** After mutations, client components call `router.refresh()` to re-render Server Components. Initial page reads remain Server Component queries/RPCs rather than self-fetches; `GET /api/consultations` exists for API symmetry and returns paginated results.

### ADR-004 — Roles in `profiles`; trigger-hardcoded student default; RLS + column grants + read-only admin policy

- **Decision:** Store roles in a profile table, force new users to `student` in a `security definer` trigger, manage promotion only via trusted SQL, expose `is_admin()` for RLS, and grant clients only the columns they need.
- **Rationale:** User-editable metadata and client-writable role columns are classic privilege-escalation paths. Relying only on UI checks would let direct PostgREST clients edit fields or statuses they should not control. RLS plus column grants provides defense in depth and makes "admin is read-only" a database fact.
- **Consequences:** Profiles are intentionally not user-editable; admin promotion is an operational SQL step; admin and student access share policies via permissive OR semantics. Admin accounts can still own personal student bookings; the dashboard filters by owner while the admin register reads all.

### ADR-005 — Status enum with terminal cancellation; no deletes

- **Decision:** Model consultation state as `scheduled | completed | cancelled`; cancellation sets a status and is terminal; reschedule reopens the row as `scheduled`.
- **Rationale:** Complete/incomplete is naturally a two-way toggle between `scheduled` and `completed`. Keeping cancelled rows preserves history for both students and the admin register; hard deletes would erase records from the admin register. Enforcing terminal cancellation in RLS keeps direct PostgREST calls consistent with the API.
- **Consequences:** Students cannot restore a cancelled consultation or edit a past state—they book a new one. There is no separate "incomplete" status; "incomplete" is the UI action that returns a completed row to `scheduled`. A `completed` row can be cancelled or rescheduled (which reopens it) until cancelled.

### ADR-006 — Pin Next.js 16.5.3; disable Cache Components

- **Decision:** Use Next.js 16.5.3 (within the allowed v15/v16 range) with the App Router, React 19 and `proxy.ts`; explicitly set `cacheComponents: false` (and omit `partialPrefetching`).
- **Rationale:** The scaffold defaulted to floating `latest` plus Cache Components. The brief requires v15/v16, so the major is pinned. Every meaningful route reads cookies/user data or performs mutations; partial prerendering shells around authenticated UI provide little benefit here and add Suspense/cache-lifetime rules that are easy to get wrong for auth pages. The proxy/cookie refresh pattern and dynamic auth pages are simpler and predictable with request-scoped rendering.
- **Consequences:** Pages are dynamic per request (as shown by the build route table). If the app later adds mostly public cached content, Cache Components can be enabled incrementally with private caches and Suspense boundaries.

### ADR-007 — shadcn/ui + Contour design language

- **Decision:** Use shadcn/ui as the component foundation and apply the visual language of the public Contour Education site (cream, navy, lime primary, blue highlight, pill buttons, Manrope, rounded cards).
- **Rationale:** The brief encourages shadcn/ui; the user asked to follow Contour's design language; using local component source avoids writing a design system from scratch while keeping the brand feel. The landing hero shows the product itself as live HTML rather than copied photography or invented proof.
- **Consequences:** Styling changes happen through tokens and the handful of wrappers, not per-page CSS. The official Contour logo vectors are vendored locally in `components/brand/logo.tsx`; no external assets are loaded at runtime. [`DESIGN.md`](../DESIGN.md) is the single source of truth for design tokens, components, page patterns and UX copy.

### ADR-008 — pnpm + pinned tooling

- **Decision:** Use pnpm (`packageManager: pnpm@12.23.0`), pin `next@16.5.3`, `eslint-config-next@16.5.3`, `typescript`, and the Supabase CLI (`3.6.0`) as an exact dev dependency with `db:*` scripts; `shadcn` is a dev-only CLI dependency.
- **Rationale:** Reproducible installs and CLI behavior across machines; the CLI's v3 config format (`config.jsonc`) is matched by the pinned dev dependency. `engines.node >= 20.9.0` documents Next 16's minimum.
- **Consequences:** Contributors should use pnpm; the lockfile is committed.

---

## 10. Operations and deployment

### 10.1 Environment variables

| Variable | Exposure | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser + server (public) | Local `http://127.0.0.1:54321` or `https://<ref>.supabase.co`. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser + server (public) | Local publishable/anon key or hosted publishable key. Never use a secret/service-role key here. |
| `NEXT_PUBLIC_SITE_URL` | Browser + server (public, optional) | Canonical public origin used for email-confirmation redirects (`/auth/callback`). Recommended in production; when unset, `resolveSiteOrigin()` falls back to the request `Origin` header and then `http://localhost:3000`. |

No other runtime env vars are required.

### 10.2 Local stack

- `supabase/config.jsonc`: `project_id: contour-mini-lms`, API port `54321`, DB port `54322`, Studio `54323`, local SMTP/Mailpit `54324`, Auth `site_url: http://localhost:3000`, additional redirect URLs for `localhost:3000/**` and `127.0.0.1:3000/**`, `enable_confirmations: false`, `minimum_password_length: 8` (matching the sign-up validation), seed path `./seed.sql`.
- `supabase start` starts containers; the Supabase CLI shells out to `docker`, so the `docker` CLI must be on `PATH`. With CLI 3.6 and `db.major_version: 17`, `supabase start` requests `public.ecr.aws/supabase/postgrest:v17.2`; if that tag is not published in your registry mirror, tag the available `postgrest:v17.2-middleware` image locally as `public.ecr.aws/supabase/postgrest:v17.2` first (the CLI then uses the cached local image).
- `supabase db reset` drops and recreates the local database from every file in `supabase/migrations` in order, then runs `supabase/seed.sql`.
- `supabase test db` (`pnpm db:test`) runs the pgTAP suite in `supabase/tests/` (70 assertions).
- `pnpm test:integration` reads the local API URL + publishable key from `supabase status -o json` and runs the opt-in Vitest suite against real local Gotrue/PostgREST; it refuses non-local URLs.
- Studio at `http://127.0.0.1:54323` can inspect tables, policies and SQL results. The demo seed passwords are local-only.

### 10.3 Hosted deployment checklist

1. Create a Supabase project; apply every migration under `supabase/migrations` (e.g. `supabase db push --remote`). Never include `seed.sql` on hosted/shared projects.
2. Set Auth Site URL to the deployed origin and add `/auth/callback` to the Redirect URLs.
3. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and (recommended) `NEXT_PUBLIC_SITE_URL` on the hosting platform.
4. If email confirmation is on, confirm the Site URL/Redirect URLs make the default email confirmation link return through `/auth/callback` (PKCE).
5. Sign up the first admin through the UI and promote them with the SQL update against `public.profiles` in the SQL editor.

### 10.4 Change workflow

- Schema changes: add a new timestamped SQL file in `supabase/migrations/`; update `supabase/tests/`; run `pnpm db:reset` and `pnpm db:test`; run `pnpm db:types` to refresh `lib/supabase/database.types.ts`; update documentation and tests.
- App changes: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`; with the local stack running, `pnpm db:test` and `pnpm test:integration`; smoke-test the flows in Section 11.4.

---

## 11. Verification and testing strategy

### 11.1 Automated tests (Vitest — 297 unit tests across 16 files; 5 opt-in integration tests in 1 skipped-by-default file)

| Test file(s) | Coverage |
| --- | --- |
| `app/api/consultations/route.test.ts`, `app/api/consultations/[id]/route.test.ts` | Route Handlers against an in-memory query-builder double: unauthenticated short-circuit, malformed JSON `400`, unsupported media type `415`, oversized body `413`, cross-origin `403` / same-origin allowance, rate-limit consumption and `429` + `Retry-After`, fail-open on RPC error, pagination query validation (`limit`/`offset` bounds & defaults → `422`), slicing, exact `total`/`hasMore`, PostgREST `416` past-the-end fallback to a count-only query (and count-fallback failure → `500`), validation `422` (missing/blank/overlong fields, unknown or owner fields, timezone-less dates, missing status, both/neither PATCH fields), check-constraint `23514` → `422` and future-trigger mapping to `scheduledAt`, database errors → generic `500` with logging, no-store/Vary headers, session-derived owner, lookup/update filters, admin/non-owner `403`, missing/malformed IDs `404`, terminal cancellation `409`, conditional-update race `409`, and the full complete → incomplete → cancel → conflict lifecycle plus reschedule reopening as `scheduled` and UTC normalisation. |
| `lib/api/http.test.ts`, `lib/api/rate-limit.test.ts` | `readJsonBody` (content-type/charset/negative types, malformed JSON, Content-Length and streaming size caps, exact boundary, custom limit), `jsonBodyError` status/code mapping, `jsonOk` pagination, `jsonError` extra headers, `isAllowedOrigin` (same-origin, missing, cross-origin, malformed, https downgrade, port mismatch, host casing/default-port normalisation, reverse-proxy headers), and `enforceRateLimit` (allow, 429, fail-open logging). |
| `lib/auth/actions.test.ts`, `lib/auth/origin.test.ts` | Auth Server Actions: missing/invalid fields, email trimming/lower-casing, message mapping for invalid credentials, unconfirmed email, existing account, weak password, rate limits (separate email-quota vs request-limit messages, including message-only fallbacks), disabled sign-ups, network and unknown errors; email-field errors for `email_address_invalid`, `email_address_not_authorized` and email validation failures (case-insensitive), plus generic fallback for non-email `validation_failed`; PKCE redirect origin resolution (`NEXT_PUBLIC_SITE_URL`, request `Origin`, localhost fallback, invalid env/header values); immediate-session vs check-email outcomes; sign-out local-scope fallback. |
| `lib/auth/session.test.ts`, `lib/api/session.test.ts` | Verified-claims parsing and null cases, profile loading/errors/missing profile, `requireProfile`/`requireAdmin`/`requireApiContext` redirects and JSON 401/500 responses (React `cache()` passes through outside a render). |
| `app/auth/callback/route.test.ts`, `lib/auth/redirect.test.ts` | Missing code, successful exchange, safe relative `next` with query string, origin preservation, configured `NEXT_PUBLIC_SITE_URL` redirects, unsafe redirect targets (absolute, protocol-relative, backslash, `javascript:`, tab/newline/CR/NUL/DEL control characters, dot-segment inputs that normalise to `//host`), safe same-origin dot-segment normalisation, percent-encoded separators, failed exchange logging and error redirect. |
| `lib/supabase/server.test.ts`, `lib/supabase/proxy.test.ts` | Server client cookie adapter + `HttpOnly`/`SameSite=Lax`/`Secure` cookie options (production flag) (`getAll`, `setAll`, swallowed write failures in Server Components, missing env error) and proxy session refresh (claims call, refreshed cookies on response/request with hardened options, repeated `setAll`, cache headers, missing env error). |
| `lib/consultations/client.test.ts` | Fetch wrapper: POST/PATCH shape, same-origin credentials, URL encoding, error envelope propagation, malformed/non-JSON/primitive payloads, 204/empty responses and network failures. |
| `lib/consultations/validation.test.ts`, `lib/consultations/pagination.test.ts` | Trimming and UTC normalisation (positive and negative offsets), blank/length boundaries, missing/non-string values, invalid calendar/clock/offset inputs, strict unknown-field rejection, single-field PATCH payloads, status enum, exact-now/past/future-instant boundary, UUID param validation, pagination query bounds/defaults, `parsePageParam`/`pageToOffset`/`totalPages` (clamping, repeat params, offset cap), `isFutureScheduleViolation`, `zodFieldErrors` grouping and `firstFieldError`. |
| `lib/consultations/format.test.ts` | Locale/timezone formatting including day-boundary timezones and invalid placeholders, `datetime-local` ↔ UTC round trips/padding/invalid input. |
| `tests/integration/postgrest.integration.test.ts` (opt-in via `pnpm test:integration`) | Real local Gotrue sign-in for seeded Mia/Leo/Admin, RLS read scoping, `consultation_status_counts()` (RLS-visible rows) / `student_consultation_status_counts()` (caller's own rows, including the admin's personal zero-vs-global check) / `list_student_consultations()` parity with visible rows/ordering/pagination/admin scoping, real PostgREST insert/update path (column grants, forged owner, past-time trigger `23514`, terminal cancellation, admin read-only), and rate-limit RPC grants/quotas incl. anonymous denial of every RPC. |

### 11.2 Database tests (pgTAP — 70 assertions)

`supabase/tests/consultations_rls.test.sql` runs in a rolled-back transaction with isolated fixture UUIDs and is executed with `pnpm db:test` against the running local stack. It asserts (all 70 pass against the local stack after `pnpm db:reset`):

- trigger-created student profiles (even when Auth metadata claims `admin`), function execute privileges for `authenticated`/`anon` (including `consultation_status_counts`, `student_consultation_status_counts`, `list_student_consultations`, `consume_rate_limit`, and denial of `enforce_future_consultation`);
- student own-row isolation, profile self-only reads, `is_admin()` false/true, and cross-student read/update denial;
- column-level restrictions on `UPDATE` (names, owner) and `INSERT` (custom id, forged status, forged owner), default `scheduled` status, and no delete privilege;
- complete → incomplete + reschedule → cancel transitions, terminal cancellation for status and time changes, and blocked self-promotion/profile inserts;
- `consultation_status_counts()` for students (own rows only) and admins (matches all visible rows), `student_consultation_status_counts()` for a student (own rows) and for an admin fixture with no bookings (zeroed, proving it never returns system-wide totals for the personal dashboard), `list_student_consultations()` ordering, limit/offset pagination, limit clamping, own-row scoping for students and admin dashboards;
- the future-time trigger: student past insert and past reschedule rejected with `23514` + message, status-only toggle on a past-dated row allowed (and restored);
- rate limiting: table access denied to students and anon, `consume_rate_limit` allows the first attempt, allows exactly 30 of 35 create attempts in one window, rejects unknown actions, tracks update quota independently, and anon cannot execute the RPCs;
- admin read-all, own-profile-only reads, blocked admin update/delete/insert for a student, anonymous denial on tables, and postcondition checks that blocked writes changed nothing.

### 11.3 Checks

- `pnpm lint` — ESLint (flat config, Next core-web-vitals + TypeScript).
- `pnpm typecheck` — `next typegen` + `tsc --noEmit` against the checked-in `Database` types and Next 16 route types.
- `pnpm test` — Vitest unit suite above (16 files, 297 tests; integration file skipped).
- `pnpm test:integration` — opt-in real local PostgREST/Auth suite (5 tests), local URL enforced.
- `pnpm build` — production compile; the route table should show dynamic routes for `/`, auth pages, protected pages, the API Route Handlers and `/auth/callback`, dynamic `/login` and `/signup`, static `/_not-found` and `/icon.svg`, and a Proxy entry. The build works without `.env.local` because the server client reads `cookies()` before checking env (so Next detects request-scoped routes); runtime still requires the Supabase env variables.
- `pnpm db:test` — pgTAP suite above (70 assertions; requires the local Supabase stack).
- `pnpm db:reset` — applies every migration + loads seed; required for manual checks.
- Production header check — `next start` responses should omit `X-Powered-By` and include `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, plus `Content-Security-Policy` and `Strict-Transport-Security` (production build).

### 11.4 End-to-end checks to run against local Supabase

1. `pnpm db:reset` (all migrations + seed complete without error) and `pnpm db:test` (70/70 pgTAP asserts) and `pnpm test:integration` (5/5).
2. Sign up a new account → empty dashboard, role Student, no admin link.
3. As Mia: create a booking via the form (success toast, row appears, summary increments); mark complete/incomplete; reschedule to a future time; cancel and confirm actions disappear.
4. As Leo in a separate browser session: only Leo's bookings are listed; `/admin` redirects to `/dashboard`; a direct `PATCH` to Mia's booking returns `404`.
5. As Admin: `/admin` lists all bookings and counts; no edit/cancel controls; API `PATCH` on another student's booking returns `403`; `GET /api/consultations` returns all rows page by page with `pagination`.
6. Sign out clears cookies; `/dashboard` and `/admin` redirect to `/login`; `/api/consultations` returns `401`.
7. Validation: empty fields show field errors and focus the first invalid field; past datetime is rejected; mismatched signup passwords show under Confirm password; wrong credentials show the mapped error.
8. API hardening: `POST` with `text/plain` → `415`; >16 KB body → `413`; `Origin: https://evil.example` → `403`; exceeding 30 creates in an hour → `429` with `Retry-After`.
9. Pagination: with more than 20 consultations, dashboard and admin show Previous/Next and "Showing X–Y of Z"; `?page=999` shows an out-of-range panel linking back; `GET /api/consultations?limit=1&offset=0` returns `pagination` with the full total.
10. Responsive: 390px dashboard cards stack cleanly, mobile Sheet navigation opens/closes, dialogs fit, no horizontal overflow.
11. Headers: production build responses carry CSP/HSTS/frame/referrer/permissions/nosniff headers without `X-Powered-By`; session cookies are `HttpOnly; Secure; SameSite=Lax`.

---

## 12. Assumptions, limitations and future work

### Assumptions

- Single-tenant use by Contour students and administrators; no organisations, locations or tutor entities are modelled.
- "Admin" is a system-wide role; there are no finer-grained permissions.
- A consultation is identified by the four booking fields plus ownership, status and timestamps; no tutor assignment, subject, duration, location or price is required.
- The student's browser clock is reasonably accurate; the API is the authority for "future".
- The landing page and brand lockup are a demonstration shell for the mini-LMS; the official Contour site remains the source of truth for public marketing content and legal pages.

### Limitations

- Lists use offset pagination (20 per page in the UI; `limit`/`offset` on the API) and have no search or status/date filters; deep offsets would favour keyset paging.
- Rate limits are fixed hourly per-user windows (30 creates / 120 updates); there is no per-IP or auth-endpoint limiting in the app (Supabase Auth supplies its own) and no CAPTCHA. The rate-limit check fails open if the RPC is unavailable.
- No availability calendar, timezone selection in the UI (browser timezone is used), reminders, notifications, or calendar integration.
- No password reset/change, email change, MFA or account deletion UI.
- No optimistic concurrency/version column; concurrent edits resolve by last write with a refresh after conflicts.
- The production CSP is a static header that keeps `'unsafe-inline'` for Next.js's inline RSC scripts/styles; a nonce-based CSP would need proxy plumbing.
- Email confirmation behavior differs between local config (off) and hosted default (on); both code paths exist but only the local immediate-session path was exercised in development without a hosted project.
- Cross-consultation constraints (double-booking, availability windows, max active bookings) are not modelled; the future-time rule is enforced in both the API and the database trigger.

### Future work

- Add Playwright browser E2E tests (including real Supabase Auth email confirmation) and run Vitest + pgTAP + integration checks in CI.
- Add keyset pagination, status/date filters and search to the admin register; add student filters for history vs upcoming.
- Add availability/slot validation and transactional booking rules; store consultation history/audit events.
- Add Auth rate limiting/CAPTCHA and a nonce-based CSP.
- Add password recovery and account settings.
- If public marketing content grows, adopt Cache Components for static sections and add structured error monitoring.

---

## 13. Repository map

```text
next.config.ts
  security headers (CSP + HSTS in production), poweredByHeader off
proxy.ts
  Next 16 session-refresh entry point
app/
  layout.tsx, globals.css, page.tsx, not-found.tsx, icon.svg
  (auth)/login/page.tsx, (auth)/signup/page.tsx
  (app)/layout.tsx, (app)/loading.tsx, (app)/error.tsx
  (app)/dashboard/page.tsx (RPC-backed, paged)
  (app)/consultations/new/page.tsx
  (app)/admin/page.tsx (paged read-only register)
  auth/callback/route.ts
  api/consultations/route.ts, api/consultations/[id]/route.ts
  (colocated *.test.ts suites for routes, auth callback, actions and lib modules)
components/
  app/app-nav.tsx
  auth/auth-shell.tsx, login-form.tsx, signup-form.tsx
  brand/logo.tsx
  consultations/booking-form.tsx, consultation-card.tsx, local-date-time.tsx, pagination-nav.tsx, status-badge.tsx
  ui/* (shadcn/ui: alert-dialog, button, dialog, external-link, input, label, sheet, skeleton, sonner, table, textarea)
lib/
  api/http.ts, api/rate-limit.ts, api/session.ts
  auth/actions.ts, auth/origin.ts, auth/redirect.ts, auth/session.ts
  consultations/client.ts, format.ts, pagination.ts, presentation.ts, types.ts, validation.ts
  site.ts
  supabase/cookies.ts, supabase/proxy.ts, supabase/server.ts, supabase/database.types.ts
  utils.ts
scripts/test-integration.mjs
supabase/
  config.jsonc, seed.sql
  migrations/20261218000000_init_mini_lms.sql
  migrations/20261218000100_pagination_counts_rules.sql
  migrations/20261218000200_student_dashboard_counts.sql
  tests/consultations_rls.test.sql (70 assertions)
tests/helpers/ (fixtures, server-only stub, in-memory query-builder double)
tests/integration/postgrest.integration.test.ts (opt-in, local only)
docs/architecture.md
DESIGN.md
README.md
```
