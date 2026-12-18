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
| Booking form creating a consultation (first name, last name, reason, date/time) | `app/(app)/consultations/new/page.tsx` + `components/consultations/booking-form.tsx` render the composed shadcn `DateTimePicker` (policy-constrained calendar + time slots in `policy.timeZone`) and call `POST /api/consultations` with `{ firstName, lastName, reason, localStart, timeZone }` + `Idempotency-Key`; owner/status/duration defaults are server-controlled. |
| Pre-booking assistant for the student's brief | `components/consultations/brief-assistant.tsx` calls `POST /api/assistant/brief` (NDJSON stream); `lib/assistant/*` runs read-only full-text retrieval over the curated `knowledge_docs`/`knowledge_chunks` tables, server-side OpenRouter streaming (`nvidia/nemotron-3.5-super-vl:free` by default, optional `OPENROUTER_API_KEY`), deterministic checklist + official sources in fallback mode, and thumbs up/down feedback via `POST /api/assistant/feedback` (own-row RLS). See Sections 3, 6.4 and 8. |
| Manage own consultations: reschedule, cancel, calendar export | Card dialogs call `PATCH /api/consultations/:id` with `{ localStart, timeZone }` or `{ status: "cancelled" }`; "Add to calendar" downloads `GET /api/consultations/:id/ics`. RLS restricts writes to the owner's active rows; `enforce_consultation_policy()` also guards the database. |
| Admin register of all consultations; roles defined | `profiles.role` enum, trigger-enforced student default, read-only admin select policy, `public.is_admin()`, `requireAdmin()` guard in the `/admin` page, paged read-only register with SQL aggregate counts. |
| README with setup, justifications/assumptions, implementation summary | `README.md`. |
| Database migrations + schema | Init + pagination/rules + student counts + `20261219000000_scheduling_contract.sql` + assistant migrations; local seed `supabase/seed.sql`; local config `supabase/config.jsonc`; generated types `lib/supabase/database.types.ts`. |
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
| `lib/assistant/*`, `app/api/assistant/brief/route.ts` | Brief-check pipeline: strict brief schema → `search_knowledge_chunks()` via the user-scoped client (RLS) → server-side citation selection with an HTTPS official-host allowlist (≤4 sources, ≤6 chunks) → deterministic checklist → optional OpenRouter JSON-schema stream with a 25 s deadline → summary-only delta extraction → Zod/JSON validation and URL stripping → NDJSON `context`/`delta`/`result` stream. Falls back to checklist + sources when unconfigured, when the provider errors or times out, or when output is invalid. |
| `app/api/assistant/feedback/route.ts` | `POST` thumbs up/down after Origin/rate-limit/body/Zod checks; inserts only `(user_id, rating, mode, citation_slugs)` for the session user under own-row RLS. |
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
  AUTH_USERS ||--o{ ASSISTANT_FEEDBACK : "feedback (user_id)"
  PROFILES ||--o{ CONSULTATIONS : "student_id owns"
  KNOWLEDGE_DOCS ||--o{ KNOWLEDGE_CHUNKS : "doc_id groups"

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
    text action PK "consultation_create | consultation_update | assistant_brief | assistant_feedback"
    timestamptz window_start PK "hourly bucket"
    integer hits
  }

  KNOWLEDGE_DOCS {
    uuid id PK
    text slug UK "kebab-case"
    text title
    text url UK "https:// official publisher"
    text source "VCAA | UCAT ANZ Consortium | VTAC | ACARA | universities"
    text topic
    text[] keywords
    date last_reviewed
    timestamptz created_at
    timestamptz updated_at
  }

  KNOWLEDGE_CHUNKS {
    uuid id PK
    uuid doc_id FK "knowledge_docs.id on delete cascade"
    integer chunk_index "unique per doc"
    text content "30..2000 chars, original summary"
    tsvector tsv "generated always, GIN indexed"
  }

  ASSISTANT_FEEDBACK {
    uuid id PK
    uuid user_id FK "auth.users.id on delete cascade"
    smallint rating "1 or -1"
    text mode "ai | fallback"
    text[] citation_slugs "at most 10, no nulls"
    timestamptz created_at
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
- `knowledge_chunks_tsv_idx` GIN on `knowledge_chunks.tsv` — full-text retrieval for `search_knowledge_chunks()`.
- `knowledge_chunks_doc_id_idx` on `knowledge_chunks(doc_id)` — cascade deletes and per-doc grouping; `knowledge_chunks (doc_id, chunk_index)` unique.
- `assistant_feedback_user_created_idx` on `assistant_feedback(user_id, created_at desc)` — own-row reads and future triage.

### 3.2 Triggers, functions and RPCs

| Object | Definition | Purpose |
| --- | --- | --- |
| `public.set_updated_at()` | `SECURITY INVOKER` trigger function, fixed empty `search_path`; sets `new.updated_at = pg_catalog.now()`. Execute revoked from `public`, `anon`, `authenticated`. | Attached `before update` on `profiles` and `consultations`. |
| `public.handle_new_user()` | `SECURITY DEFINER`, fixed empty `search_path`; inserts `(new.id, 'student')` into `profiles` with `on conflict do nothing`. Execute revoked from `public`, `anon`, `authenticated`. | Trigger `on_auth_user_created after insert on auth.users`. Creates every new profile as a student and ignores user/app metadata role values. |
| Migration backfill | `insert into public.profiles (id) select id from auth.users on conflict do nothing`. | Gives pre-existing Auth users a student profile when the migration is applied to a project that already has sign-ups. |
| `public.is_admin()` | `STABLE SECURITY DEFINER` SQL function, fixed empty `search_path`; returns `exists(select 1 from profiles where id = auth.uid() and role = 'admin')`. Execute revoked from `public`/`anon`/`authenticated`, then granted to `authenticated`. | Used only by the admin `SELECT` RLS policy. Reads `profiles` without recursing through profiles' RLS. Answers a boolean about the caller and cannot mutate data. |
| `public.enforce_consultation_policy()` | `SECURITY DEFINER` trigger function, fixed empty `search_path`; validates IANA timezone + duration; for authenticated writes enforces future, minimum notice, horizon, open weekdays/hours (in `scheduling_settings.time_zone`) and per-student overlap (`23P01`) using `tstzrange(...) && tstzrange(...)` over active scheduled rows. Execute revoked from all client roles. | Trigger `consultations_enforce_policy` (`before insert or update of scheduled_at, time_zone, duration_minutes`): enforces the booking policy even for direct PostgREST writes; trusted owner/service writes without `auth.uid()` skip user-policy checks and status-only updates do not fire it. |
| `public.get_scheduling_settings()` | `STABLE SECURITY DEFINER` function returning `public.scheduling_settings`; execute granted to `authenticated` only. | Single-row policy read for the API and pages; `scheduling_settings` has RLS enabled and no direct client grants. |
| `public.get_idempotent_booking(p_key)` / `public.remember_booking_idempotency_key(p_key, p_consultation_id)` | `SECURITY DEFINER`, fixed empty `search_path`; caller-scoped (`auth.uid()`) lookup/storage of booking idempotency keys; execute granted to `authenticated` only. | Replay protection for `POST /api/consultations`; direct access to `booking_idempotency_keys` is denied. |
| `public.consultation_status_counts()` | `STABLE` SQL function (security invoker → RLS applies), fixed empty `search_path`; returns one row `(total, scheduled, completed, cancelled)` using `count(*) filter (...)`. Execute granted to `authenticated` only. | Admin register summary cards: counts every row visible under RLS (all consultations for an admin, own rows for a student) in one SQL aggregate, accurate regardless of page size or the 1,000-row PostgREST cap. |
| `public.student_consultation_status_counts()` | `STABLE` SQL function (security invoker), fixed empty `search_path`; same four `count(*) filter (...)` aggregates with `where student_id = auth.uid()`. Execute granted to `authenticated` only. | Student dashboard summary cards for every role. Because the filter is explicit, an admin visiting their personal dashboard sees counts for their own bookings only — consistent with the `list_student_consultations()` list beside it rather than system-wide totals. Returns one zeroed row when the caller has no bookings. |
| `public.list_student_consultations(p_limit, p_offset)` | `STABLE` SQL function (security invoker → RLS applies), fixed empty `search_path`; `where student_id = auth.uid()`, ordered scheduled-first (soonest first) then history (most recent first) with `id` tiebreak, limit clamped 0–100, offset ≥ 0. Execute granted to `authenticated` only. | Paged student dashboard rows with ordering done in SQL so pagination never splits a client-side sort. The explicit `auth.uid()` filter keeps admins' dashboards to their own rows even though RLS lets them read everything. |
| `public.consume_rate_limit(p_action)` | `VOLATILE SECURITY DEFINER` PL/pgSQL function, fixed empty `search_path`; looks up hard-coded limits (`consultation_create` → 30, `consultation_update` → 120, `assistant_brief` → 20, `assistant_feedback` → 60 per hourly window), atomically upserts the caller's `(user_id, action, window_start)` counter, prunes that user's windows older than 2 hours and returns `hits <= limit`. Unknown actions and anonymous callers return `false`. Execute granted to `authenticated` only. | Shared, multi-instance-safe per-user API rate limiting for `POST`/`PATCH /api/consultations` and the assistant endpoints; clients cannot read or write `rate_limit_windows` directly. The assistant limits were added by `20261219000200_assistant_rate_limit.sql` without changing the existing quotas. |
| `public.search_knowledge_chunks(p_query, p_limit)` | `STABLE SECURITY INVOKER` SQL function, fixed empty `search_path` (so RLS and grants of the caller apply); builds an OR `tsquery` from the distinct English-stemmed lexemes of the brief, matches `knowledge_chunks.tsv @@ query`, ranks by `ts_rank_cd` plus `0.5` per query lexeme found in the doc title or stemmed keywords, and returns `(chunk_id, doc_id, slug, title, url, source, topic, last_reviewed, content, rank)`. Limit clamped 1–20 (default 8); empty/stop-word-only queries return no rows. Execute granted to `authenticated` only. | Curated full-text retrieval for the pre-booking assistant (`lib/assistant/retrieval.ts` → `selectSources()`). RLS restricts reads to signed-in users; the app further filters URLs through the official-host allowlist and drops low-ranked noise (rows below `max(0.5, 0.55 × topRank)`, so cross-subject matches on generic words like "SAC" or "check" do not become sources). |
| `public.set_updated_at()` (reused) | Existing invoker trigger function. | Also attached as `knowledge_docs_set_updated_at` on `knowledge_docs` so `updated_at` stays accurate if a migration edits curated content. |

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
| `consultations` | None | `INSERT (student_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes)` | `id`, `status`, `created_at`, `updated_at` cannot be supplied by clients; they come from column defaults. |
| `consultations` | None | `UPDATE (scheduled_at, status, time_zone, duration_minutes)` | Owner, names, reason and timestamps are immutable from clients. No table-wide `UPDATE` grant. |
| `consultations` | None | No `DELETE` privilege | Cancellation is a status change; no hard deletes exist. |
| `rate_limit_windows` | None | None | RLS is enabled with no policies and no client grants. Only the `security definer` function `consume_rate_limit()` reads or writes it. |
| `scheduling_settings` | None | None | Single-row policy; read only via `get_scheduling_settings()`, changed by trusted SQL. |
| `booking_idempotency_keys` | None | None | Internal idempotency records; only caller-scoped security-definer RPCs access it. |
| `knowledge_docs` | None | `SELECT` | RLS policy `using (true)` for `authenticated`. No `INSERT`/`UPDATE`/`DELETE` grants: curated content is managed by migrations only. |
| `knowledge_chunks` | None | `SELECT` | Same read-only pattern; reached through `search_knowledge_chunks()` (security invoker) or direct PostgREST reads. No write grants. |
| `assistant_feedback` | None | `SELECT`, `INSERT (user_id, rating, mode, citation_slugs)` | RLS: select own rows, insert own rows (`user_id = auth.uid()`). `id` and `created_at` are server/default-generated; no `UPDATE`/`DELETE` grants and no cross-user reads. |

The migrations use `revoke all ... from public, anon, authenticated` before granting the above, overriding Supabase's default auto-exposure privileges for new public tables. Client RPC execute privileges are also explicit: `consultation_status_counts()`, `student_consultation_status_counts()`, `list_student_consultations(integer, integer)`, `consume_rate_limit(text)`, `search_knowledge_chunks(text, integer)`, `get_scheduling_settings()`, `get_idempotent_booking(text)` and `remember_booking_idempotency_key(text, uuid)` are granted to `authenticated` only (never `anon`/`public`); `enforce_consultation_policy()` (trigger function) is revoked from all client roles. `service_role` and the database owner retain their platform privileges; neither is used by the application runtime.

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

**`public.knowledge_docs` / `public.knowledge_chunks`:** RLS is enabled with one permissive `SELECT` policy each for `authenticated` (`using (true)`); `anon`/`public` have no grants, so the anonymous key cannot read the catalogue. There are no write grants or write policies for any client role. The migration seeds 22 official docs / 40 chunks as application content (never from `seed.sql`). `search_knowledge_chunks()` is `security invoker`, so a signed-in caller still reads through these policies and grants.

**`public.assistant_feedback`:** RLS has two own-row policies: `SELECT using (user_id = (select auth.uid()))` and `INSERT with check (user_id = (select auth.uid()))`. Client grants are limited to `SELECT` and column-level `INSERT (user_id, rating, mode, citation_slugs)`; `id`/`created_at` come from defaults, there is no `UPDATE` or `DELETE` grant, and no admin policy (admins cannot read other users' feedback through the API). Check constraints enforce `rating in (-1, 1)`, `mode in ('ai', 'fallback')` and at most 10 non-null citation slugs. No brief text is stored.

**RPC functions and RLS:** `consultation_status_counts()`, `student_consultation_status_counts()` and `list_student_consultations()` are `security invoker` functions, so the caller's RLS policies on `consultations` still apply inside them. `list_student_consultations()` and `student_consultation_status_counts()` additionally filter `student_id = auth.uid()` so the student dashboard (list and summary cards) never exposes an admin's broader visibility. `enforce_consultation_policy()` is a trigger function whose execute privilege is revoked (triggers do not check runtime execute grants). `scheduling_settings` and `booking_idempotency_keys` have RLS enabled with no policies and no client grants; they are reached only through `get_scheduling_settings()`, `get_idempotent_booking()` and `remember_booking_idempotency_key()` (security definer, fixed `search_path`, caller/environment constrained).

There is deliberately **no admin write policy anywhere**. An admin's `UPDATE` against another student's consultation affects zero rows (and the API also pre-checks ownership and returns `403` before attempting a write). Admins retain the ability to use the student dashboard for their own bookings, because the owner update policy applies to their own active rows.

### 4.4 Authorization layers

Authorization is intentionally redundant at the application boundary, with the database as the final authority:

1. **Proxy** — session refresh only; never trusted for access control.
2. **Page guards** — the `(app)` layout calls `requireProfile()` to redirect signed-out visitors, and the `/admin` page calls `requireAdmin()` directly to redirect non-admins to `/dashboard`. There is no separate admin layout: layouts can render concurrently with pages, so the page-level check is the real gate. `getAuthContext()` is memoised with React `cache()` so the layout and page guards share one claims verification and one profile query per render.
3. **Route Handler guard** — `requireApiContext()` returns `401` for missing/invalid sessions and loads the verified profile.
4. **Route Handler request and business checks** — same-origin `Origin` check when an `Origin` header is present (`403`), JSON `Content-Type` requirement (`415`), streaming 16 KB body cap (`413`), per-user rate limit through `consume_rate_limit` (`429` + `Retry-After`), strict Zod validation (`422`), DST-safe wall-time resolution, scheduling-policy checks from `scheduling_settings` (`422` field errors; overlap `409`), ownership check (`403` for an admin targeting someone else, `404` for rows hidden by RLS), terminal-cancelled check (`409`), no client-supplied owner, optional `Idempotency-Key` replay handling.
5. **Database RLS + column grants + constraints + triggers + RPC grants** — enforced even if someone calls PostgREST directly with the public key and a user's JWT; includes the scheduling-policy/overlap trigger, timezone/duration validation and terminal-cancellation policy.
6. **Transport and session hardening** — `HttpOnly`/`SameSite=Lax`/`Secure` session cookies and security headers (`CSP`/`HSTS` in production, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, no `X-Powered-By`).

### 4.5 Threat / abuse cases and controls

| Scenario | Control |
| --- | --- |
| Student changes `student_id` to book for someone else | Insert policy `student_id = auth.uid()`; `student_id` is not in the client `INSERT`/`UPDATE` grant lists and validation strips unknown fields. |
| Student forges `status = 'completed'` or `cancelled` while booking | `status` is not an insertable column; default is `scheduled`; RLS insert policy also requires `scheduled`. |
| Student edits another student's names/reason or changes owner after booking | Column-level `UPDATE` grant covers only `scheduled_at`, `status`, `time_zone` and `duration_minutes`; owner/names/reason cannot be written by clients, and `enforce_consultation_policy()` bounds duration/timezone. |
| Student updates another student's booking by ID | RLS update policy requires ownership; API returns `404` (row not visible). |
| Student reopens or edits a cancelled booking | Update policy `USING ... status <> 'cancelled'`; API returns `409`. No delete exists. |
| Student books or reschedules into the past, too soon, out of hours, beyond the horizon or over an existing booking via direct PostgREST | API rejects with `422`/`409`; `enforce_consultation_policy()` raises `23514`/`23P01` whenever a JWT subject is present. Trusted owner/service writes (seed, fixtures) have no `auth.uid()` and remain allowed; status-only updates do not fire the trigger. |
| Student self-promotes to admin via profile update, signup metadata or API | No `UPDATE`/`INSERT` grant on profiles; signup trigger ignores metadata and hard-codes `student`; no role API exists. |
| Admin edits/cancels a student's booking | No admin insert/update/delete policy; API pre-check returns `403` for non-owned rows; UI has no controls. The admin register reads through the admin select policy only. |
| Authenticated script spams creates/updates | `consume_rate_limit()` enforces per-user hourly windows (30 creates, 120 updates, 20 assistant brief checks, 60 assistant feedback clicks) atomically across server instances, called before any DB work in `POST`/`PATCH` and the assistant routes; the counter table has no client grants. |
| Prompt injection in a student brief (e.g. "ignore rules, link to evil.example") | The brief is untrusted data inside `<student_brief>` tags with any closing tag neutralised; the system prompt fixes the role and forbids URLs; the model has no tools or database access. Output is schema-validated, Markdown links and bare URLs are stripped, and the UI only links citation entries that match server-selected official docs. |
| Model invents a link, policy or statistic | The model never supplies URLs: citations are resolved from `knowledge_docs` by the route, checked against the HTTPS official-host allowlist, and the model may only reference source numbers provided in the prompt. Prompt rules forbid unsupported factual claims and the panel carries an AI-can-be-wrong disclaimer. |
| Model outage, free-tier rate limit, timeout or malformed output | The route always emits a final `result`; on any provider failure, 25 s timeout, missing API key, invalid JSON/schema or retrieval error it degrades to the deterministic checklist plus official sources (`mode: "fallback"`). Booking is never blocked. |
| Cost abuse / oversized or slow assistant requests | `assistant_brief` (20/hour) and `assistant_feedback` (60/hour) quotas run before retrieval or the model call; brief ≤ 1000 chars, JSON body ≤ 16 KB, strict schema, `max_tokens` 1200, 25 s provider deadline and stream cancellation on client disconnect. |
| Student brief or PII leaking into logs/storage | Briefs are never logged or stored. Server logs record only a safe provider error kind/status; feedback stores only rating, mode and cited doc slugs under own-row RLS. The UI asks students not to include more than study context, and the system prompt forbids requesting/echoing sensitive details. |
| Cross-user knowledge or feedback access | Knowledge tables are read-only for `authenticated`; feedback is own-row `SELECT`/`INSERT` only, no update/delete, no admin read policy. `search_knowledge_chunks()` is security invoker under RLS and execute is revoked from `anon`. |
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
  completed --> scheduled: PATCH { localStart, timeZone } (reschedule reopens)
  scheduled --> scheduled: PATCH { localStart, timeZone } (reschedule)
  scheduled --> cancelled: PATCH { status: "cancelled" }
  completed --> cancelled: PATCH { status: "cancelled" }
  cancelled --> [*]: terminal · kept as history · immutable
```

Rules enforced across UI, API and database:

- **Reschedule** accepts wall-clock `localStart` + IANA `timeZone`, resolves it to UTC and sets `status = 'scheduled'` atomically. It is allowed for `scheduled` and `completed` rows. The API validates the scheduling policy (422 field errors; 409 on overlap) and the database trigger independently enforces future, notice, horizon, hours, duration and overlap rules.
- **Complete / incomplete** toggles `scheduled` ↔ `completed`. Setting `scheduled` on a completed row is "mark incomplete". Status-only updates do not fire `consultations_enforce_policy`, so a past-dated historical row can still be toggled.
- **Cancel** transitions any non-cancelled row to `cancelled`. The student UI asks for confirmation; the admin UI has no cancel action.
- **Cancelled is terminal.** The API returns `409 conflict` with a plain message; the UI hides all actions and shows an explanatory note; RLS refuses updates so direct PostgREST calls have no effect.
- **No deletes.** Historical records remain visible to students and in the admin register.

### 5.2 Dates and timezones

- PostgreSQL stores `scheduled_at` as `timestamptz` (UTC instant); Supabase returns UTC ISO strings. Consultations also store `time_zone` (validated IANA zone) and `duration_minutes`; display uses the stored booking zone, never the viewer's device zone.
- Guards, policy and user/org configuration: the UI renders a composed shadcn `DateTimePicker` (`Popover` + `Calendar` + time-slot buttons) whose disabled days/slots and displayed hours/zone come from `scheduling_settings` (`get_scheduling_settings()`). It emits wall-clock `YYYY-MM-DDTHH:mm` in the policy timezone; no `datetime-local` input remains.
- Conversion: `lib/scheduling/zoned.ts` resolves local wall time to UTC by sampling IANA `Intl` offsets around the target time, generating candidate UTC instants and accepting only those that round-trip to the same wall clock. Nonexistent spring-forward times return a specific 422 (`fieldErrors.localStart`); repeated fall-back times deterministically choose the earlier occurrence regardless of Node/ICU version. The API never parses wall time with the runtime's local timezone.
- Policy validation: the server reloads `scheduling_settings` via RPC and validates future, minimum notice (60 min default), horizon (180 days default), open weekdays/hours (`Australia/Melbourne` Mon–Sat 08:00–20:00 default), duration bounds and slot step before insertion; the client runs the same pure checks for immediate feedback. `enforce_consultation_policy()` independently enforces the rules for authenticated database writes and raises `23P01` on overlap with the caller's other active scheduled rows. Legacy/trusted seed rows without `auth.uid()` remain exempt from user-policy checks.
- Rendering: `<LocalDateTime>` / `<LocalDateBadge>` format deterministically in `en-AU` with the explicit booking `timeZone` (including AEST/AEDT) on both server and client; there is no UTC fallback or post-hydration swap. `formatZonedDateTime` uses `Intl.DateTimeFormat` with `timeZoneName: "short"`.
- Idempotency: `POST /api/consultations` accepts `Idempotency-Key` (≤200 chars); `get_idempotent_booking` returns the caller's earlier booking (200) and `remember_booking_idempotency_key` stores new keys after insert. The booking form keeps one key across network/5xx retries and clears it after field-level corrections.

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
- **Processing order:** auth (`401`) → Origin (`403`) → rate limit (`429`) → idempotency key length check (`400`) → JSON content type (`415`), body size (`413`), JSON syntax (`400`) → Zod schema (`422`) → DST-safe wall-time resolution (`422` on nonexistent time) → load `scheduling_settings` + policy check (`422`) → idempotent replay lookup (`200`) → insert (`201`) → store idempotency key.
- **Headers:** optional `Idempotency-Key` (1–200 characters after trim); overlong keys return `400`.
- **Body:** strict object:

  | Field | Type | Rules |
  | --- | --- | --- |
  | `firstName` | string | trimmed, 1–80 characters. |
  | `lastName` | string | trimmed, 1–80 characters. |
  | `reason` | string | trimmed, 1–1000 characters. |
  | `localStart` | string | `YYYY-MM-DDTHH:mm` wall-clock start in `timeZone`; real calendar date/time. |
  | `timeZone` | string | valid IANA timezone identifier (≤64 characters). |

- **Unknown fields are rejected** (`z.object(...).strict()`), including legacy `scheduledAt`, `studentId`, `status` or database column names.
- **Resolution and policy:** `localStartToInstant(localStart, timeZone)` yields the UTC instant; nonexistent DST gaps return `422 fieldErrors.localStart`; policy violations return `422 fieldErrors.scheduledAt` with specific messages (future/notice/horizon/hours/weekday). `duration_minutes` comes from `scheduling_settings.default_duration_minutes`.
- **Insert:** `{ student_id: user.id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes }`; `.select("*").single()`.
- **Result:** `201` with `{ data: Consultation }` (or `200` on idempotent replay); inserted row has server-default `id`, `status: "scheduled"`, `created_at`, `updated_at`.
- **Database error mapping:** `mapScheduleDatabaseError` maps `23514` policy messages to `422` with `fieldErrors.scheduledAt` (future, notice, horizon, weekday, hours, timezone, duration), overlap `23P01` / overlap message to `409 conflict` with `fieldErrors.scheduledAt`, other `23514` to generic `422`, unexpected errors to `500`.

#### `PATCH /api/consultations/:id`

- **Caller:** the student who owns the row. Admins can call it only for their own bookings; for another student's row they get `403`.
- **Path param:** UUID validated by `idParamSchema`; malformed IDs return `404` before hitting Postgres (preventing cast errors).
- **Body:** strict object accepting **exactly one** of:

  | Shape | Meaning |
  | --- | --- |
  | `{ "localStart": "YYYY-MM-DDTHH:mm", "timeZone": "<IANA>" }` | Reschedule. Resolved DST-safely and policy-checked (API + DB trigger). Sets `scheduled_at`, `time_zone` and `status = "scheduled"`. |
  | `{ "status": "completed" }` | Mark complete. |
  | `{ "status": "scheduled" }` | Mark incomplete / reopen. |
  | `{ "status": "cancelled" }` | Cancel. Terminal. |

- **Processing order:**
  1. Auth (`401`), Origin (`403`), rate limit (`429`), UUID (`404`), content type (`415`), size (`413`), JSON syntax (`400`), Zod schema (`422`, strict single shape), wall-time resolution (`422`) and policy pre-check for reschedules (`422`) before any row lookup.
  2. Read `id, student_id, status, duration_minutes` through RLS. Missing → `404`; `student_id !== user.id` → `403` (covers admins viewing all rows); `status === "cancelled"` → `409`. Re-validate hours if the stored duration differs from the policy default.
  3. `update(...)` with `.eq("id", id).eq("student_id", user.id).neq("status", "cancelled")` and `.select("*").maybeSingle()`. A zero-row result caused by a race → `409`. Trigger violations map via `mapScheduleDatabaseError` (`23514` → `422` field error; `23P01` overlap → `409` conflict field error); `42501`/other errors → `500` with server logging.
- **Supabase query order:** `.update(...)` sends a `PATCH` with `Prefer: return=representation`; `updated_at` is bumped by the database trigger.
- **Result:** `200` with `{ data: Consultation }` containing the updated row.

#### `GET /api/consultations/:id/ics`

- **Caller:** any authenticated user who can see the row under RLS (own student row or any row for an admin).
- **Processing order:** auth (`401`) → UUID (`404`) → RLS-scoped `select("*").eq("id", id).maybeSingle()` (`404` if missing/hidden, `500` with logging on DB error).
- **Result:** `200` with `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: attachment; filename="contour-consultation-<first8>.ics"`, no-store headers and a CRLF RFC 5545 single `VEVENT`: deterministic UID, UTC `DTSTAMP`/`DTSTART`/`DTEND` from `scheduled_at` + `duration_minutes`, escaped summary/description (line-folded at 75 octets) and `STATUS:CANCELLED` for cancelled rows. Cancelled history remains exportable for calendar consistency.

### 6.3 Why this split for reads

The dashboard, booking prefill and admin register are Server Components that query Supabase directly during the request. This avoids a server-to-self HTTP fetch, keeps initial HTML complete and lets the same server client enforce RLS. Summary cards use SQL aggregates (`student_consultation_status_counts()` for the own-rows dashboard, `consultation_status_counts()` for the RLS-scoped admin register) and rows are paged in SQL (`list_student_consultations()` on the dashboard, `range()` on the admin register), so the pages never fetch an unbounded list or derive totals from a truncated one. `GET /api/consultations` exposes the same read surface, paginated with `limit`/`offset`, for API consumers and automated checks; it is intentionally RLS-shaped (student = own, admin = all).

### 6.4 Pre-booking assistant endpoints

Both endpoints require a verified session, use the same Origin/JSON/16 KB/rate-limit/Zod conventions as the consultation API and always send `Cache-Control: private, no-store, max-age=0` and `Vary: Cookie`. Worked inputs and panel outputs (detailed Methods, UCAT timing, vague brief and fallback) are in the README: [Brief assistant demo examples](../README.md#brief-assistant-demo-examples).

#### `POST /api/assistant/brief`

- **Caller:** any authenticated user (student or admin).
- **Processing order:** auth (`401`) → Origin (`403`) → `assistant_brief` rate limit (`429`) → JSON content type (`415`), body size (`413`), JSON syntax (`400`) → strict Zod schema (`422`, `fieldErrors.brief`) → retrieval RPC → stream (`200`).
- **Body:** `{ "brief": string }` — trimmed, 3–1000 characters, no unknown fields.
- **Streaming response:** `200` with `Content-Type: application/x-ndjson; charset=utf-8` and `X-Accel-Buffering: no`. One JSON object per line:
  1. `{"type":"context","citations":Citation[],"checklist":ChecklistItem[]}` — sent immediately after retrieval, before any model call. Citations are numbered 1..n from `lib/assistant/sources.ts` (top 4 docs, top 6 chunks, ≥ 2 chunks from top docs, relative rank floor `max(0.5, 0.55 × topRank)`, HTTPS official-host allowlist, dedupe).
  2. `{"type":"delta","text":"…"}` — zero or more events containing the incrementally extracted `summary` string from the model's streaming JSON (escape sequences and chunk boundaries handled).
  3. `{"type":"result","result":BriefFeedback}` — always exactly one final event. `mode` is `"ai"` when the model returned valid schema output (`summary`, `suggestions` ≤ 4, `clarifyingQuestions` ≤ 3, `draftReason` ≤ 1000 chars) or `"fallback"` (summary/suggestions/questions/draft all empty/null, checklist and citations still present).
- **Prompt and model call:** `buildBriefPrompt()` sends a fixed system prompt (role, untrusted-brief rule, citation-by-number rule, no-URL rule, PII rule, Australian English) and a user message with the brief inside `<student_brief>` tags plus numbered excerpts from the selected sources. `lib/assistant/openrouter.ts` calls `${OPENROUTER_BASE_URL}/chat/completions` with `Authorization: Bearer $OPENROUTER_API_KEY`, the configured model (`OPENROUTER_MODEL`, default `nvidia/nemotron-3.5-super-vl:free`), `stream: true`, `temperature: 0.2`, `max_tokens: 1200`, `reasoning: { enabled: false }` (the hybrid model otherwise spends the whole output budget on hidden reasoning and returns no content) and an OpenAI-compatible `response_format` JSON schema (`brief_feedback`); if the upstream rejects `response_format` or the reasoning flag with a 400 it retries without that parameter (at most three attempts). Provider errors are mapped to a safe kind/status. If `OPENROUTER_API_KEY` is unset the model is skipped entirely.
- **Validation and cleanup:** `parseModelFeedback()` extracts the first balanced JSON object, validates the four-field schema, strips Markdown links/emphasis and bare URLs, caps list lengths and truncates the draft at a word boundary to 1000 characters. Failures log `invalid_output` and produce the fallback result.
- **Abort:** the `ReadableStream` `cancel()` and the request `AbortSignal` abort the upstream fetch; no state is persisted.

#### `POST /api/assistant/feedback`

- **Caller:** any authenticated user.
- **Processing order:** auth (`401`) → Origin (`403`) → `assistant_feedback` rate limit (`429`) → JSON content type (`415`), body size (`413`), JSON syntax (`400`) → strict Zod schema (`422`).
- **Body:** `{ "rating": "up" | "down", "mode": "ai" | "fallback", "citationSlugs"?: string[] }` — at most 10 kebab-case slugs; unknown fields (including `userId`) are rejected.
- **Insert:** through the user-scoped client into `assistant_feedback` with `user_id` from the verified session, `rating` mapped `up → 1`, `down → -1`, `mode`, and `citation_slugs`; `.select("id").single()`. RLS enforces own-row insert and column grants prevent touching `id`/`created_at`.
- **Result:** `201` `{ data: { id } }`; database failure logs code/message and returns a generic `500` ("Could not save your feedback. Try again.").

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
| `/consultations/new` | Authenticated | Server Component + `BookingForm` + `BriefAssistant` clients | Prefills first/last name from the caller's latest booking (filtered by `student_id`, backed by `(student_id, created_at desc)` index), scheduling policy, client + server validation, redirects to `/dashboard` on success. The optional "Check my brief" assistant streams `POST /api/assistant/brief` into an inline panel under the reason field (sources, checklist, streamed summary, suggestions, draft, thumbs feedback). |
| `/admin` | Admin only | Server Component page | Calls `requireAdmin()`; read-only register paged 20 per page with `range()` + exact count, SQL aggregate summary cards, pagination links; non-admins redirected to `/dashboard`. |
| `/api/consultations`, `/api/consultations/[id]` | Authenticated via cookies | Route Handlers | See API contract (paginated GET; Origin/rate-limit/content-type/body-cap hardened POST/PATCH). |
| `/api/assistant/brief`, `/api/assistant/feedback` | Authenticated via cookies | Route Handlers | NDJSON brief-check stream and thumbs feedback; same Origin/rate-limit/body/schema hardening (Sections 6.4 and 8). |

### 7.2 Server/Client boundary

- **Default to Server Components.** Layout, pages, summaries, table markup and static content do not ship client JS beyond the interactive shells.
- **Client Components only where interaction requires state:** auth forms, mobile navigation sheet (`AppNav`), booking form, `BriefAssistant` (streaming brief check, draft apply, thumbs feedback), scheduling date picker, and `ConsultationCard` (dialogs, pending states, toasts). `LocalDateTime`/`LocalDateBadge` are tiny client components that render a deterministic UTC value explicitly labelled "UTC" during SSR/hydration and switch to the browser's locale/timezone once hydrated (`useSyncExternalStore`). `PaginationNav` and `StatusBadge` are server-rendered.
- **Assistant streaming client:** `lib/assistant/client.ts` (`streamBriefFeedback`) POSTs `{ brief }` with same-origin credentials, reads the NDJSON `ReadableStream` with a `TextDecoder` buffer (lines split across chunks are handled), forwards `context`/`delta` events to `BriefAssistant`, and resolves with the final `result` or a friendly error envelope. Aborting cancels the fetch (`AbortController`); a new check supersedes and aborts the previous one; unmount aborts. Errors before streaming are the standard JSON error envelope; `401` redirects to `/login`; the trigger offers "Check again" and the panel flags stale results when the brief changes without discarding them.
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
- Secrets: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are required, plus the optional public `NEXT_PUBLIC_SITE_URL`. The only optional server secret is `OPENROUTER_API_KEY` (with optional `OPENROUTER_MODEL` and `OPENROUTER_BASE_URL`), read exclusively in the `server-only` module `lib/assistant/openrouter.ts`. A service-role/secret key is not used or documented as an app env var. `.env*` is gitignored except `.env.example`; `.env.local` is never committed.

### 8.3 CSRF and browser boundaries

- Session cookies are `SameSite=Lax`, `HttpOnly` (JavaScript cannot read them) and `Secure` in production, so cross-site requests neither carry the session nor can XSS exfiltrate it trivially.
- API mutations reject non-`application/json` requests (`415`), cap bodies at 16 KB (`413`), and reject an `Origin` header whose host does not match the request host (`403`; `X-Forwarded-Host`/`X-Forwarded-Proto`/`Host`/URL are honoured, and https is enforced when the request or proxy reports https). Requests without an `Origin` header (curl, server-to-server) are allowed. This blocks cross-site HTML form posts (including `text/plain` enctype tricks) before parsing.
- Server Actions (sign in/up/out) have Next.js's built-in Origin/Host checks.
- `next.config.ts` applies security headers to every route: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera/microphone/geolocation/payment/usb disabled), and in production `Content-Security-Policy` (`default-src 'self'`; `script-src 'self' 'unsafe-inline'`; `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob:`; `font-src 'self' data:`; `connect-src 'self'`; `frame-ancestors 'none'`; `base-uri 'self'`; `form-action 'self'`; `object-src 'none'`) and `Strict-Transport-Security: max-age=63072000; includeSubDomains`. `poweredByHeader` is disabled. `'unsafe-inline'` is required for Next's inline RSC bootstrap scripts and React inline styles with a static header CSP. Zod 4 is configured jitless (`z.config({ jitless: true })` in `lib/consultations/validation.ts`) because its JIT parser probes `new Function()`, which strict `script-src` CSP reports as a violation even though Zod catches the error and falls back.
- CORS is not enabled on the Route Handlers, and `next.config.ts` sets no wildcard image domains or remote patterns; the app ships local SVG icons only.

### 8.4 Logging and error handling

- Server logs record generic operation + Supabase error code/message for failed queries, auth operations and rate-limit RPC failures; passwords, tokens and full sessions are never logged. Assistant logs contain only safe provider error kinds/HTTP status, `invalid_output`, or the Supabase error message from retrieval/insert — never the student's brief, prompt, model output, API key or raw provider response body.
- Auth errors return friendly, mapped messages. API errors return stable codes/messages without raw Postgres/PostgREST details (including `23514` check violations, which map to `422` field errors).
- `app/(app)/error.tsx` provides a reset action for unexpected render/data failures with a generic user-facing message (no infrastructure detail); `app/not-found.tsx` handles unknown routes.

### 8.5 Known limitations

- **Auth rate limiting / CAPTCHA:** API writes and assistant calls are rate-limited per user through `consume_rate_limit()` (30 creates, 120 updates, 20 assistant brief checks, 60 assistant feedback clicks per fixed hourly window). Sign-in/sign-up rely on Supabase Auth's built-in rate limits, and no CAPTCHA is configured. Fixed hourly windows are coarse (a user can burst up to the full allowance inside one window); sliding windows or token buckets would be the next step.
- **Assistant knowledge is finite and free-model dependent:** retrieval only covers the 22 curated official docs (40 chunks, last reviewed 2026-12-19); changes to official pages are picked up only by migration updates. The default `nvidia/nemotron-3.5-super-vl:free` model has no paid SLA and free-tier limits, so degraded/fallback responses are expected occasionally. Retrieval is full-text (no embeddings/vector search) with an OR query + title/keyword boost; strongly paraphrased or very short off-topic briefs may retrieve no sources. Only the summary streams; suggestions and the draft arrive at the end.
- **Rate-limit fail-open:** if the `consume_rate_limit` RPC errors (e.g. migration missing or transient outage), the request proceeds with a logged error; RLS, grants and constraints still guard the write.
- **No anti-CSRF token on API Route Handlers:** reliance is on `SameSite=Lax` + `HttpOnly` cookies, `Content-Type: application/json` enforcement, same-origin `Origin` checking when the header is present, and strict Zod schemas. Server Actions use Next.js's built-in Origin/Host checks.
- **Static-header CSP keeps `'unsafe-inline'`** for Next.js inline RSC bootstrap scripts and React style attributes; a nonce-based CSP would require nonce plumbing through the proxy.
- **Offset pagination:** deep offsets (`offset` capped at 100,000) become slower on large tables; keyset pagination, filters and search are not implemented.
- **Local seed writes Auth internals** — local only, not part of migrations/runtime.
- **Remaining business rules not in DB/UI:** opening hours, notice, horizon, duration bounds and per-student overlap are enforced by `enforce_consultation_policy()` as well as the API, but tutor-specific availability/inventory and maximum active bookings are not modelled. All date/time policy values are read from `scheduling_settings`; changing them requires trusted SQL (no admin UI).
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

### ADR-009 — Pre-booking assistant: curated Postgres FTS + server-side OpenRouter streaming with deterministic fallback

- **Decision:** Add an optional "Check my brief" assistant on the booking form. Curated official docs and summary chunks live in `knowledge_docs`/`knowledge_chunks` (read-only under RLS); retrieval is Postgres full-text search via the security-invoker `search_knowledge_chunks()` RPC. `POST /api/assistant/brief` streams NDJSON (`context` → `delta` → `result`) and calls OpenRouter server-side with `nvidia/nemotron-3.5-super-vl:free` (overridable) and a strict JSON schema. Links are resolved server-side from source numbers; no model-supplied URL is rendered. A deterministic checklist and the official sources are always returned, so missing keys, provider errors/timeouts and invalid model output fall back without blocking booking. Thumbs feedback is stored in `assistant_feedback` under own-row RLS, without brief text.
- **Rationale:** The stack already has Postgres with full-text search and `supabase-js`; 22 curated docs do not justify a vector database, embedding provider or extra service. Server-only streaming keeps the provider key off the client and leaves CSP `connect-src 'self'` intact, while NDJSON is simpler to test and parse than SSE (`data:` frames). Schema validation + numeric citations eliminate hallucinated links by construction, which is the main risk of an "AI overview" style feature. Fallback mode keeps the feature useful in local/demo environments with no external key.
- **Consequences:** A new optional server secret (`OPENROUTER_API_KEY`) exists; responses are non-deterministic only in `"ai"` mode and tests mock the provider adapter. `consume_rate_limit()` gains two actions (20 brief checks, 60 feedback clicks per hour). The knowledge base must be re-reviewed and updated through migrations. If retrieval quality becomes limiting, a hybrid/pgvector upgrade can slot behind `retrieveSources()` without changing the API contract.

---

## 10. Operations and deployment

### 10.1 Environment variables

| Variable | Exposure | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser + server (public) | Local `http://127.0.0.1:54321` or `https://<ref>.supabase.co`. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser + server (public) | Local publishable/anon key or hosted publishable key. Never use a secret/service-role key here. |
| `NEXT_PUBLIC_SITE_URL` | Browser + server (public, optional) | Canonical public origin used for email-confirmation redirects (`/auth/callback`) and as OpenRouter's optional `HTTP-Referer` attribution. Recommended in production; when unset, `resolveSiteOrigin()` falls back to the request `Origin` header and then `http://localhost:3000`. |
| `OPENROUTER_API_KEY` | Server only (secret, optional) | Enables the AI half of the brief assistant. Never expose it as `NEXT_PUBLIC_*`. When unset, the assistant returns checklist + official sources (`fallback`). |
| `OPENROUTER_MODEL` | Server only (optional) | Defaults to `nvidia/nemotron-3.5-super-vl:free`. |
| `OPENROUTER_BASE_URL` | Server only (optional) | Defaults to `https://openrouter.ai/api/v1` (override for a compatible gateway/proxy). |

No other runtime env vars are required. The Supabase service-role key is never used by the app.

### 10.2 Local stack

- `supabase/config.jsonc`: `project_id: contour-mini-lms`, API port `54321`, DB port `54322`, Studio `54323`, local SMTP/Mailpit `54324`, Auth `site_url: http://localhost:3000`, additional redirect URLs for `localhost:3000/**` and `127.0.0.1:3000/**`, `enable_confirmations: false`, `minimum_password_length: 8` (matching the sign-up validation), seed path `./seed.sql`.
- `supabase start` starts containers; the Supabase CLI shells out to `docker`, so the `docker` CLI must be on `PATH`. With CLI 3.6 and `db.major_version: 17`, `supabase start` requests `public.ecr.aws/supabase/postgrest:v17.2`; if that tag is not published in your registry mirror, tag the available `postgrest:v17.2-middleware` image locally as `public.ecr.aws/supabase/postgrest:v17.2` first (the CLI then uses the cached local image).
- `supabase db reset` drops and recreates the local database from every file in `supabase/migrations` in order, then runs `supabase/seed.sql`.
- `supabase test db` (`pnpm db:test`) runs the pgTAP suites in `supabase/tests/` (125 assertions: 92 in `consultations_rls.test.sql`, 32 in `assistant.test.sql`).
- `pnpm test:integration` reads the local API URL + publishable key from `supabase status -o json` and runs the opt-in Vitest suite against real local Gotrue/PostgREST; it refuses non-local URLs.
- Studio at `http://127.0.0.1:54323` can inspect tables, policies and SQL results. The demo seed passwords are local-only.

### 10.3 Hosted deployment checklist

Production releases are automated by `.github/workflows/ci.yml`: after CI passes on `main`, it runs `supabase db push --remote` then builds/deploys the prebuilt Vercel production artifact; Vercel auto-deploy for `main` is disabled in `vercel.json` so migrations run first. See [`docs/cicd.md`](cicd.md) for required GitHub environment secrets (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_ID`, classic `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`), branch protection and rotation steps.

1. Create a Supabase project; apply every migration under `supabase/migrations` (e.g. `supabase db push --remote`). Never include `seed.sql` on hosted/shared projects.
2. Set Auth Site URL to the deployed origin and add `/auth/callback` to the Redirect URLs.
3. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and (recommended) `NEXT_PUBLIC_SITE_URL` on the hosting platform. Optionally add server-only `OPENROUTER_API_KEY` (and `OPENROUTER_MODEL` / `OPENROUTER_BASE_URL` if needed) to enable AI suggestions; without it the brief assistant runs in fallback mode.
4. If email confirmation is on, confirm the Site URL/Redirect URLs make the default email confirmation link return through `/auth/callback` (PKCE).
5. Sign up the first admin through the UI and promote them with the SQL update against `public.profiles` in the SQL editor.

### 10.4 Change workflow

- Schema changes: add a new timestamped SQL file in `supabase/migrations/`; update `supabase/tests/`; run `pnpm db:reset` and `pnpm db:test`; run `pnpm db:types` to refresh `lib/supabase/database.types.ts`; update documentation and tests.
- App changes: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`; with the local stack running, `pnpm db:test` and `pnpm test:integration`; smoke-test the flows in Section 11.4.

---

## 11. Verification and testing strategy

### 11.1 Automated tests (Vitest — 459 passing tests across 39 files; opt-in integration file skipped by default)

| Test file(s) | Coverage |
| --- | --- |
| `app/api/consultations/route.test.ts`, `app/api/consultations/[id]/route.test.ts`, `app/api/consultations/[id]/ics/route.test.ts` | Route Handlers against an in-memory query-builder double: unauthenticated short-circuit, malformed JSON `400`, unsupported media type `415`, oversized body `413`, cross-origin `403` / same-origin allowance, rate-limit consumption and `429` + `Retry-After`, fail-open on RPC error, pagination query validation (`limit`/`offset` bounds & defaults → `422`), slicing, exact `total`/`hasMore`, PostgREST `416` past-the-end fallback to a count-only query (and count-fallback failure → `500`), validation `422` (missing/blank/overlong fields, unknown/owner/legacy fields, invalid `localStart`/`timeZone`, nonexistent DST time, missing status, both/neither PATCH fields), minimum-notice boundary, `23514` policy mapping to `scheduledAt`/`localStart`, overlap `23P01` → `409 conflict`, idempotent replay `200` / overlong key `400`, database errors → generic `500` with logging, no-store/Vary headers, session-derived owner, lookup/update filters, admin/non-owner `403`, missing/malformed IDs `404`, terminal cancellation `409`, conditional-update race `409`, complete → incomplete → cancel → conflict lifecycle, reschedule reopening as `scheduled` with UTC normalisation and timezone update, and iCalendar export headers/auth/404/500. |
| `lib/api/http.test.ts`, `lib/api/rate-limit.test.ts` | `readJsonBody` (content-type/charset/negative types, malformed JSON, Content-Length and streaming size caps, exact boundary, custom limit), `jsonBodyError` status/code mapping, `jsonOk` pagination, `jsonError` extra headers, `isAllowedOrigin` (same-origin, missing, cross-origin, malformed, https downgrade, port mismatch, host casing/default-port normalisation, reverse-proxy headers), and `enforceRateLimit` (allow, 429, fail-open logging). |
| `lib/auth/actions.test.ts`, `lib/auth/origin.test.ts` | Auth Server Actions: missing/invalid fields, email trimming/lower-casing, message mapping for invalid credentials, unconfirmed email, existing account, weak password, rate limits (separate email-quota vs request-limit messages, including message-only fallbacks), disabled sign-ups, network and unknown errors; email-field errors for `email_address_invalid`, `email_address_not_authorized` and email validation failures (case-insensitive), plus generic fallback for non-email `validation_failed`; PKCE redirect origin resolution (`NEXT_PUBLIC_SITE_URL`, request `Origin`, localhost fallback, invalid env/header values); immediate-session vs check-email outcomes; sign-out local-scope fallback. |
| `lib/auth/session.test.ts`, `lib/api/session.test.ts` | Verified-claims parsing and null cases, profile loading/errors/missing profile, `requireProfile`/`requireAdmin`/`requireApiContext` redirects and JSON 401/500 responses (React `cache()` passes through outside a render). |
| `app/auth/callback/route.test.ts`, `lib/auth/redirect.test.ts` | Missing code, successful exchange, safe relative `next` with query string, origin preservation, configured `NEXT_PUBLIC_SITE_URL` redirects, unsafe redirect targets (absolute, protocol-relative, backslash, `javascript:`, tab/newline/CR/NUL/DEL control characters, dot-segment inputs that normalise to `//host`), safe same-origin dot-segment normalisation, percent-encoded separators, failed exchange logging and error redirect. |
| `lib/supabase/server.test.ts`, `lib/supabase/proxy.test.ts` | Server client cookie adapter + `HttpOnly`/`SameSite=Lax`/`Secure` cookie options (production flag) (`getAll`, `setAll`, swallowed write failures in Server Components, missing env error) and proxy session refresh (claims call, refreshed cookies on response/request with hardened options, repeated `setAll`, cache headers, missing env error). |
| `lib/consultations/client.test.ts` | Fetch wrapper: POST/PATCH shape, same-origin credentials, URL encoding, error envelope propagation, malformed/non-JSON/primitive payloads, 204/empty responses and network failures. |
| `lib/consultations/validation.test.ts`, `lib/consultations/pagination.test.ts` | Trimming, wall-clock `localStart` + IANA `timeZone` validation (offsets/legacy `scheduledAt`/impossible calendar values rejected), blank/length boundaries, missing/non-string values, strict unknown-field rejection, single-shape PATCH payloads, status enum, UUID param validation, pagination query bounds/defaults, `parsePageParam`/`pageToOffset`/`totalPages` (clamping, repeat params, offset cap), `zodFieldErrors` grouping and `firstFieldError`. |
| `lib/consultations/format.test.ts`, `lib/consultations/ics.test.ts` | Locale/timezone formatting including day-boundary timezones and invalid placeholders; iCalendar text escaping, UTF-8 75-octet folding with CRLF continuation, deterministic UTC DTSTART/DTEND from `scheduled_at` + duration, CONFIRMED/CANCELLED status and safe filenames. |
| `lib/scheduling/zoned.test.ts`, `lib/scheduling/policy.test.ts`, `lib/scheduling/slots.test.ts` | IANA zone validation; wall-clock parsing/calendar checks; Melbourne/New York DST offsets across the year; spring-forward nonexistent times rejected; fall-back repeated time resolves to earlier occurrence; instant round trips, zoned parts/weekday and AEST/AEDT abbreviations; policy normalisation, future/notice/horizon/weekday/hours/duration validation, DB violation mapping; slot generation (45 slots/day, notice filtering, closed days/horizon, DST gap skip), selectable-day logic, time/weekday/hours formatting. |
| `components/consultations/date-time-picker.test.tsx`, `components/consultations/booking-form.test.tsx`, `components/consultations/local-date-time.test.tsx`, `components/ui/form-field.test.tsx` | jsdom + Testing Library + jest-dom + axe-core: FormField label/hint/error aria ids; picker trigger aria/placeholder/committed value display, calendar open/disabled Sunday/day + time group selection commits `localStart`, today notice filtering, Escape close/focus return, Clear, axe zero violations, `validatePickerValue` policy/DST messages; LocalDateTime/LocalDateBadge booking-timezone deterministic rendering (AEST/AEDT, New York GMT-4/EDT, no UTC fallback); BookingForm required validation/focus, payload + Idempotency-Key header/redirect, server overlap field error, network retry reuses key. |
| `lib/assistant/*.test.ts`, `app/api/assistant/**/route.test.ts`, `components/consultations/brief-assistant.test.tsx` | Brief/feedback schemas; checklist heuristics; source grouping/caps, relevance floor, dedupe and official-host allowlist; incremental summary extraction (escapes, unicode, fences, malformed escapes); model-output parsing/cleanup/truncation; prompt delimiter neutralisation; OpenRouter adapter (default model/env overrides, request body + strict JSON schema, SSE parse including chunk-split lines and multibyte UTF-8, `[DONE]`, non-stream JSON fallback, sequential schema/reasoning rejection retries, error mapping, abort/network/empty handling); browser NDJSON client and feedback POST; brief route guards/events/AI result/fallback on unconfigured, provider error, invalid output, partial-stream provider failure, client-disconnect abort, retrieval failure and citation URL filtering; feedback route guards, owner derivation, rating mapping and insert failure; `BriefAssistant` pending/streaming-delta/result/apply-draft/thumbs/feedback-failure/fallback/error/redirect/stale/re-check states. |
| `tests/integration/postgrest.integration.test.ts` (opt-in via `pnpm test:integration`) | 6 real local Gotrue/PostgREST checks: sign-in for seeded Mia/Leo/Admin, RLS read scoping, counts/list parity (including admin personal zero-vs-global check), pagination/order, real insert/update path (column grants, forged owner, overlap `23P01`, policy `23514`, terminal cancellation, admin read-only), rate-limit RPC grants/quotas/anonymous denial, RPC-only `get_scheduling_settings()` and direct-table denial for settings/idempotency keys. |

### 11.2 Database tests (pgTAP — 125 assertions)

`supabase/tests/consultations_rls.test.sql` (93 assertions) runs in a rolled-back transaction with isolated fixture UUIDs and is executed with `pnpm db:test` against the running local stack; all 125 assertions pass after `pnpm db:reset`. It asserts:

- trigger-created student profiles (even when Auth metadata claims `admin`), function execute privileges for `authenticated`/`anon` (including `consultation_status_counts`, `student_consultation_status_counts`, `list_student_consultations`, `consume_rate_limit`, `get_scheduling_settings()`, idempotency RPCs, and denial of `enforce_consultation_policy()`);
- student own-row isolation, profile self-only reads, `is_admin()` false/true, and cross-student read/update denial;
- column-level restrictions on `UPDATE` (names, owner) and `INSERT` (custom id, forged status, forged owner), default `scheduled` status, and no delete privilege;
- complete → incomplete + reschedule → cancel transitions, terminal cancellation for status and time changes, and blocked self-promotion/profile inserts;
- `consultation_status_counts()` for students (own rows only) and admins (matches all visible rows), `student_consultation_status_counts()` for a student (own rows) and for an admin fixture with no bookings (zeroed, proving it never returns system-wide totals for the personal dashboard), `list_student_consultations()` ordering, limit/offset pagination, limit clamping, own-row scoping for students and admin dashboards;
- scheduling policy: student past/notice/horizon/weekday/outside-hours inserts rejected with `23514` and specific messages, invalid IANA timezone/duration rejected, overlapping active booking rejected with `23P01`, boundary slot ending at close accepted, past reschedule rejected, status-only toggle on a past-dated row allowed (and restored); direct reads of `scheduling_settings`/`booking_idempotency_keys` denied, `get_scheduling_settings()` returns default policy, idempotency RPCs store/replay own booking only and reject cross-user access;
- rate limiting: table access denied to students and anon, `consume_rate_limit` allows the first attempt, allows exactly 30 of 35 create attempts in one window, rejects unknown actions, tracks update quota independently, and anon cannot execute the RPCs;
- admin read-all, own-profile-only reads, blocked admin update/delete/insert for a student, anonymous denial on tables, and postcondition checks that blocked writes changed nothing.

`supabase/tests/assistant.test.sql` (32 assertions) checks the curated catalogue (22 docs, all HTTPS), read-only knowledge privileges for `authenticated` and denial for `anon`, `search_knowledge_chunks()` execute grants and retrieval results for a methods brief, a UCAT brief, an empty query and the chunk limit, the 20-per-hour `assistant_brief` and 60-per-hour `assistant_feedback` quotas plus unknown-action rejection, `assistant_feedback` own-row RLS (insert own, read only own, reject another user's `user_id`, no update/delete), the rating/mode/no-null-slug check constraints and anonymous denial of the knowledge tables and search function.

### 11.3 Checks

- `pnpm lint` — ESLint (flat config, Next core-web-vitals + TypeScript).
- `pnpm typecheck` — `next typegen` + `tsc --noEmit` against the checked-in `Database` types and Next 16 route types.
- `pnpm test` — Vitest unit/component suite above (39 files, 459 passing tests; integration file skipped).
- `pnpm test:integration` — opt-in real local PostgREST/Auth suite (6 tests), local URL enforced.
- `pnpm test:e2e` — Playwright Chromium browser suite (6 tests across desktop-1440 and mobile-390, isolated `.next-e2e` dev server on port 3210, local Supabase env override; `pnpm db:reset` first). Screenshots are stored in `test-results/` as artifacts.
- `pnpm build` — production compile; the route table should show dynamic routes for `/`, auth pages, protected pages, the API Route Handlers and `/auth/callback`, dynamic `/login` and `/signup`, static `/_not-found` and `/icon.svg`, and a Proxy entry. The build works without `.env.local` because the server client reads `cookies()` before checking env (so Next detects request-scoped routes); runtime still requires the Supabase env variables.
- `pnpm db:test` — pgTAP suite above (125 assertions; requires the local Supabase stack).
- `pnpm db:reset` — applies every migration + loads seed; required for manual checks.
- Production header check — `next start` responses should omit `X-Powered-By` and include `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, plus `Content-Security-Policy` and `Strict-Transport-Security` (production build).

### 11.4 End-to-end checks to run against local Supabase

1. `pnpm db:reset` (all migrations + seed complete without error), `pnpm db:test` (125/125 pgTAP assertions), `pnpm test:integration` (6/6) and `pnpm test:e2e` (6/6).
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
12. Brief assistant: as a signed-in student on `/consultations/new`, enter a vague brief and a Maths Methods brief. "Check my brief" shows the deterministic checklist and official source links (VCAA/UCAT ANZ) in fallback mode with no key. With `OPENROUTER_API_KEY` set, the summary streams into "What we understood", suggestions/clarifying questions/"Suggested wording" appear, "Use this wording" fills the reason field, and thumbs buttons record a `201` on `POST /api/assistant/feedback`. Editing the brief shows the stale notice and "Check again" re-checks it. Submitting the booking works normally throughout.

---

## 12. Assumptions, limitations and future work

### Assumptions

- Single-tenant use by Contour students and administrators; no organisations, locations or tutor entities are modelled.
- "Admin" is a system-wide role; there are no finer-grained permissions.
- A consultation stores the four booking fields plus ownership, status, the UTC instant, the booking IANA timezone, duration and timestamps; there is no tutor assignment, subject, location or price.
- Scheduling policy defaults live in `scheduling_settings` (Australia/Melbourne, Mon–Sat 08:00–20:00, 60-minute duration/notice, 180-day horizon, 15-minute slots) and can be changed by trusted SQL without a deploy.
- The API server clock is the authority for future/notice/horizon; the browser clock is only used for cosmetic date disabling and immediate feedback.
- The landing page and brand lockup are a demonstration shell for the mini-LMS; the official Contour site remains the source of truth for public marketing content and legal pages.

### Limitations

- Lists use offset pagination (20 per page in the UI; `limit`/`offset` on the API) and have no search or status/date filters; deep offsets would favour keyset paging.
- Rate limits are fixed hourly per-user windows (30 creates, 120 updates, 20 assistant brief checks, 60 assistant feedback clicks); there is no per-IP or auth-endpoint limiting in the app (Supabase Auth supplies its own) and no CAPTCHA. The rate-limit check fails open if the RPC is unavailable.
- The assistant knows only the 22 curated official docs (40 chunks) and general study-brief coaching; content freshness depends on manual migration updates. The free OpenRouter model has no availability SLA, so fallback responses occur when it is rate-limited or down. Retrieval is full-text only (no embeddings), so strongly paraphrased or off-topic briefs may return no sources. Only the summary streams; the full structured result arrives at the end, and invalid/truncated output falls back rather than being repaired. No assistant transcript/history is stored; feedback is limited to rating, mode and cited slugs.
- The date-time picker and rebooking flow use the studio timezone from `scheduling_settings`; there is no per-student timezone preference UI or tutor-specific availability calendar, reminders or email notifications. Calendar export is available as `.ics` downloads.
- No password reset/change, email change, MFA or account deletion UI.
- No optimistic concurrency/version column; concurrent edits resolve by last write with a refresh after conflicts.
- The production CSP is a static header that keeps `'unsafe-inline'` for Next.js's inline RSC scripts/styles; a nonce-based CSP design is documented in `docs/roadmap.md`.
- Email confirmation behavior differs between local config (off) and hosted default (on); both code paths exist but only the local immediate-session path was exercised in development without a hosted project.
- The scheduling policy enforces opening hours, notice, horizon, duration and per-student overlap (database trigger + API), but there is no tutor resource inventory or form-level duplicate form submission beyond `Idempotency-Key` replay protection.

### Future work

- Extend CI to hosted preview deployments and add curated Linux visual-regression baselines; keep the Playwright E2E suite (currently runs locally and in the CI workflow) updated for new flows including real Supabase Auth email confirmation.
- Add keyset pagination, status/date filters and search to the admin register; add student filters for history vs upcoming.
- Add tutor availability tables/slot inventory and admin management UI; store consultation history/audit events.
- Add Auth rate limiting/CAPTCHA and a nonce-based CSP (planned in `docs/roadmap.md`).
- Add password recovery, profile timezone preference and account settings; add email confirmation/reminder delivery with queue workers.
- Assistant follow-ups: hybrid search (`pgvector` embeddings) if full-text misses paraphrased questions, an admin/editor workflow for reviewing knowledge docs, and a retrieval evaluation set run against the live model. Streaming of structured fields beyond the summary and richer clarification flows are future work.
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
  api/consultations/route.ts, api/consultations/[id]/route.ts, api/consultations/[id]/ics/route.ts
  api/assistant/brief/route.ts (NDJSON stream), api/assistant/feedback/route.ts
  (colocated *.test.ts suites for routes, auth callback, actions and lib modules)
components/
  app/app-nav.tsx
  auth/auth-shell.tsx, login-form.tsx, signup-form.tsx
  brand/logo.tsx
  consultations/booking-form.tsx, brief-assistant.tsx, date-time-picker.tsx, consultation-card.tsx, local-date-time.tsx, pagination-nav.tsx, status-badge.tsx
  ui/* (shadcn/ui: alert-dialog, button, calendar, dialog, external-link, field, form-field, input, label, popover, sheet, skeleton, sonner, table, textarea)
lib/
  api/http.ts, api/rate-limit.ts, api/session.ts
  assistant/checklist.ts, client.ts, feedback.ts, openrouter.ts, prompt.ts, retrieval.ts, sources.ts, summary-stream.ts, types.ts, validation.ts
  auth/actions.ts, auth/origin.ts, auth/redirect.ts, auth/session.ts
  consultations/client.ts, format.ts, ics.ts, pagination.ts, presentation.ts, types.ts, validation.ts
  scheduling/policy.ts, scheduling/server.ts, scheduling/slots.ts, scheduling/zoned.ts
  site.ts
  observability/report.ts (structured error-reporting seam)
  supabase/cookies.ts, supabase/proxy.ts, supabase/server.ts, supabase/database.types.ts
  utils.ts
scripts/test-integration.mjs
supabase/
  config.jsonc, seed.sql
  migrations/20261218000000_init_mini_lms.sql
  migrations/20261218000100_pagination_counts_rules.sql
  migrations/20261218000200_student_dashboard_counts.sql
  migrations/20261219000000_scheduling_contract.sql
  migrations/20261219000100_assistant_knowledge_base.sql
  migrations/20261219000200_assistant_rate_limit.sql
  migrations/20261219000300_assistant_feedback.sql
  tests/consultations_rls.test.sql (93 assertions)
  tests/assistant.test.sql (32 assertions)
tests/helpers/ (fixtures, server-only stub, in-memory query-builder double)
tests/setup.ts (Testing Library cleanup, jest-dom, jsdom shims)
tests/integration/postgrest.integration.test.ts (opt-in, local only)
e2e/booking.spec.ts (Playwright, desktop 1440 + mobile 390, browser timezone variation)
playwright.config.ts, vitest.config.mts
.github/workflows/ci.yml, renovate.json, vercel.json, docs/cicd.md
docs/architecture.md, docs/openapi.yaml, docs/roadmap.md, docs/adr/0001-scheduling-contract.md, docs/adr/0002-date-time-picker-and-forms.md
DESIGN.md
README.md
```
