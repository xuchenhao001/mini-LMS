# Architecture — Contour Learning Hub Mini-LMS

This document describes how the mini-LMS is put together: runtime architecture, data model, role and RLS design, consultation lifecycle, API contract, frontend structure, security analysis and the decisions behind the stack. It matches the code in this repository; file references point to the implementation.

---

## 1. Scope and requirements traceability

| Requirement | Implementation |
| --- | --- |
| Authentication (sign up, login, logout) | Supabase Auth via `@supabase/ssr`; Server Actions in `lib/auth/actions.ts`; login/signup pages under `app/(auth)`; PKCE confirmation callback at `app/auth/callback`; session refresh in `proxy.ts` / `lib/supabase/proxy.ts`. |
| Student dashboard listing the student's consultations | `app/(app)/dashboard/page.tsx` queries by `student_id = user.id` through an RLS-scoped server client; cards rendered by `components/consultations/consultation-card.tsx`. |
| Mark individual consultations complete/incomplete | Card button calls `PATCH /api/consultations/:id` with `{ status: "completed" }` or `{ status: "scheduled" }`. |
| Booking form creating a consultation (first name, last name, reason, datetime) | `app/(app)/consultations/new/page.tsx` + `components/consultations/booking-form.tsx` call `POST /api/consultations`; only those four fields are submitted (owner/status/defaults are server-controlled). |
| Manage own consultations: reschedule, cancel | Card dialogs call `PATCH /api/consultations/:id` with `{ scheduledAt }` or `{ status: "cancelled" }`. RLS restricts writes to the owner's active rows. |
| Admin view of all consultations; roles defined | `profiles.role` enum, trigger-enforced student default, read-only admin select policy, `public.is_admin()`, `requireAdmin()` guard in the `/admin` page, read-only register UI. |
| README with setup, justifications/assumptions, implementation summary | `README.md`. |
| Database migrations + schema | `supabase/migrations/20261218000000_init_mini_lms.sql`; local seed `supabase/seed.sql`; local config `supabase/config.jsonc`. |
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
| `proxy.ts` → `lib/supabase/proxy.ts` | Runs on every non-static request. Creates a request-scoped Supabase client from request cookies, calls `auth.getClaims()`, and copies refreshed cookies plus `@supabase/ssr` cache headers onto both the downstream request and the response. Does **not** make authorization decisions. |
| `lib/supabase/server.ts` | Request-scoped server client used by Server Components, Server Actions and Route Handlers. Writes refreshed cookies via `cookies().set`; ignores write failures from Server Components (the proxy is responsible for refresh writes). Uses the `Database` generic for typed queries. |
| `lib/auth/session.ts` | Server-only Data Access Layer: `getSessionUser`, `getAuthContext` (verified claims + RLS-scoped client + profile + role), `requireProfile` (redirect to `/login`), `requireAdmin` (redirect non-admins to `/dashboard`). |
| `lib/auth/actions.ts` | `"use server"` auth actions with Zod validation, friendly error mapping and redirects. |
| `app/auth/callback/route.ts` | PKCE code exchange (`exchangeCodeForSession`) for email confirmation links; sanitises the `next` param via `safeNextPath`. |
| `app/api/consultations/route.ts` | `GET` list visible rows; `POST` create a booking for the session user. |
| `app/api/consultations/[id]/route.ts` | `PATCH` reschedule or change status with ownership, terminal-state and validation checks. |
| Server Components under `app/(app)` | Render the shell, dashboard, booking form defaults and admin register from RLS-scoped queries. Mutations are delegated to Client Components calling the API. |
| Client Components (`components/consultations/*`, `components/auth/*`, `components/app/app-nav.tsx`) | Forms, dialogs, pending states, toasts, mobile navigation sheet and `router.refresh()` after successful mutations. |
| Supabase Auth / PostgREST / PostgreSQL | Identity, JWT issuance and refresh, Data API, and the authoritative authorization layer (RLS, grants, triggers, constraints). |

### 2.3 Request lifecycle

1. **Landing (`GET /`)** — the proxy refreshes any existing session, then `getSessionUser()` redirects signed-in users to `/dashboard`. Signed-out visitors see the public overview page.
2. **Protected page (`GET /dashboard`, `/consultations/new`, `/admin`)** — proxy refreshes tokens; the `(app)` layout calls `requireProfile()`; the page repeats the profile/admin check it needs. Dashboard and booking prefill queries filter explicitly by `user.id`; the admin register relies on the admin select policy.
3. **Route Handler (`/api/consultations...`)** — `requireApiContext()` verifies claims and loads the profile, returning JSON `401`/`500` instead of redirecting. Each query runs through the same user-scoped server client, so PostgREST executes it as the `authenticated` role with the user's JWT and RLS applies.
4. **Server Action (auth)** — validates input with Zod, calls Supabase Auth, lets `@supabase/ssr` persist session cookies, then `redirect()`s. Successful actions throw Next's redirect signal outside any `try/catch`.

---

## 3. Data model

### 3.1 Entity relationship

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "trigger creates (id)"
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
```

Enums:

- `public.user_role`: `student`, `admin`.
- `public.consultation_status`: `scheduled`, `completed`, `cancelled`.

Indexes:

- `consultations_student_schedule_idx (student_id, scheduled_at)` — student dashboard and owner updates.
- `consultations_schedule_idx (scheduled_at)` — admin register ordering / future scheduling queries.

### 3.2 Triggers and functions

| Object | Definition | Purpose |
| --- | --- | --- |
| `public.set_updated_at()` | `SECURITY INVOKER` trigger function, fixed empty `search_path`; sets `new.updated_at = pg_catalog.now()`. Execute revoked from `public`, `anon`, `authenticated`. | Attached `before update` on `profiles` and `consultations`. |
| `public.handle_new_user()` | `SECURITY DEFINER`, fixed empty `search_path`; inserts `(new.id, 'student')` into `profiles` with `on conflict do nothing`. Execute revoked from `public`, `anon`, `authenticated`. | Trigger `on_auth_user_created after insert on auth.users`. Creates every new profile as a student and ignores user/app metadata role values. |
| Migration backfill | `insert into public.profiles (id) select id from auth.users on conflict do nothing`. | Gives pre-existing Auth users a student profile when the migration is applied to a project that already has sign-ups. |
| `public.is_admin()` | `STABLE SECURITY DEFINER` SQL function, fixed empty `search_path`; returns `exists(select 1 from profiles where id = auth.uid() and role = 'admin')`. Execute revoked from `public`/`anon`/`authenticated`, then granted to `authenticated`. | Used only by the admin `SELECT` RLS policy. Reads `profiles` without recursing through profiles' RLS. Answers a boolean about the caller and cannot mutate data. |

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

The migration uses `revoke all ... from public, anon, authenticated` before granting the above, overriding Supabase's default auto-exposure privileges for new public tables. `service_role` and the database owner retain their platform privileges; neither is used by the application runtime.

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

There is deliberately **no admin write policy anywhere**. An admin's `UPDATE` against another student's consultation affects zero rows (and the API also pre-checks ownership and returns `403` before attempting a write). Admins retain the ability to use the student dashboard for their own bookings, because the owner update policy applies to their own active rows.

### 4.4 Authorization layers

Authorization is intentionally redundant at the application boundary, with the database as the final authority:

1. **Proxy** — session refresh only; never trusted for access control.
2. **Page guards** — the `(app)` layout calls `requireProfile()` to redirect signed-out visitors, and the `/admin` page calls `requireAdmin()` directly to redirect non-admins to `/dashboard`. There is no separate admin layout: layouts can render concurrently with pages, so the page-level check is the real gate.
3. **Route Handler guard** — `requireApiContext()` returns `401` for missing/invalid sessions and loads the verified profile.
4. **Route Handler business checks** — ownership check (`403` for an admin targeting someone else, `404` for rows hidden by RLS), terminal-cancelled check (`409`), strict Zod validation (`422`), no client-supplied owner.
5. **Database RLS + column grants + constraints** — enforced even if someone calls PostgREST directly with the public key and a user's JWT.

### 4.5 Threat / abuse cases and controls

| Scenario | Control |
| --- | --- |
| Student changes `student_id` to book for someone else | Insert policy `student_id = auth.uid()`; `student_id` is not in the client `INSERT`/`UPDATE` grant lists and validation strips unknown fields. |
| Student forges `status = 'completed'` or `cancelled` while booking | `status` is not an insertable column; default is `scheduled`; RLS insert policy also requires `scheduled`. |
| Student edits another student's names/reason or changes owner after booking | Column-level `UPDATE` grant covers only `scheduled_at` and `status`; owner/names/reason cannot be written by clients. |
| Student updates another student's booking by ID | RLS update policy requires ownership; API returns `404` (row not visible). |
| Student reopens or edits a cancelled booking | Update policy `USING ... status <> 'cancelled'`; API returns `409`. No delete exists. |
| Student self-promotes to admin via profile update, signup metadata or API | No `UPDATE`/`INSERT` grant on profiles; signup trigger ignores metadata and hard-codes `student`; no role API exists. |
| Admin edits/cancels a student's booking | No admin insert/update/delete policy; API pre-check returns `403` for non-owned rows; UI has no controls. Admin view reads through the admin select policy only. |
| Unauthenticated access to data or APIs | `anon` has no table privileges; page guards redirect to `/login`; Route Handlers return JSON `401`. |
| JWT/session forgery | `auth.getClaims()` verifies the access token (local JWKS or Auth server) rather than trusting decoded cookies; cookies are SSR-managed with SameSite defaults, and refreshed responses carry no-store cache headers. |
| Open redirect via `?next=` | `safeNextPath()` only allows single-slash-relative paths, rejecting `//host`, backslashes and absolute URLs. |
| SQL injection | All app queries use `supabase-js`/PostgREST filters and parameters; Zod refines path params before use; API accepts no free-form SQL/filter strings. |
| CDN/proxy caching a private response or refreshed session | Every API response includes `Cache-Control: private, no-store, max-age=0` and `Vary: Cookie`; the proxy forwards `@supabase/ssr`'s cache headers on token refresh; auth pages are dynamic. |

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

- **Reschedule** accepts a future ISO instant and sets `status = 'scheduled'` atomically. It is allowed for `scheduled` and `completed` rows.
- **Complete / incomplete** toggles `scheduled` ↔ `completed`. Setting `scheduled` on a completed row is "mark incomplete".
- **Cancel** transitions any non-cancelled row to `cancelled`. The student UI asks for confirmation; the admin UI has no cancel action.
- **Cancelled is terminal.** The API returns `409 conflict` with a plain message; the UI hides all actions and shows an explanatory note; RLS refuses updates so direct PostgREST calls have no effect.
- **No deletes.** Historical records remain visible to students and in the admin register.

### 5.2 Dates and timezones

- PostgreSQL stores `scheduled_at` as `timestamptz`; Supabase returns UTC ISO strings.
- Browser `<input type="datetime-local">` values have no timezone. `toDateTimeLocalValue()` formats the current instant into the browser's local `YYYY-MM-DDTHH:mm`; `dateTimeLocalToIso()` parses the chosen local value with `new Date(value)` (browser local timezone) and converts it to a UTC ISO instant. The API only accepts ISO instants with an explicit timezone (`z.iso.datetime({ offset: true })`).
- API create/reschedule require the instant to be strictly after the server's `Date.now()`; the client checks the same before sending for immediate feedback.
- Display uses `Intl.DateTimeFormat` with the viewer's locale/timezone. Because a Server Component and the browser can be in different timezones, `<LocalDateTime>` / `<LocalDateBadge>` render a deterministic UTC fallback during SSR and the hydration render, then use `useSyncExternalStore` to detect hydration and re-render with the browser's timezone. This avoids hydration mismatches without `suppressHydrationWarning` and guarantees the displayed time is the viewer's local time after hydration. Reschedule dialogs compute their initial value in the browser.
- The future-time rule is enforced in the API, not as a database `CHECK` (since `now()` is not immutable and seed/history data may contain past times). A student calling PostgREST directly could insert/reschedule their own row to a past time; this does not cross tenant or role boundaries.

---

## 6. API contract

### 6.1 Conventions

- Base path: `/api/consultations`.
- JSON request/response with `Content-Type: application/json`.
- Auth: Supabase session cookies (`@supabase/ssr`). `getClaims()` verifies the JWT; no custom bearer token format.
- All responses include `Cache-Control: private, no-store, max-age=0` and `Vary: Cookie`.
- Malformed/missing session → `401`; invalid JSON syntax → `400`; schema/business validation → `422` with `fieldErrors`; hidden/nonexistent row → `404`; admin writing another student's row → `403`; terminal state conflict → `409`; unexpected server/PostgREST failures are logged server-side and returned as a generic `500`.
- Database errors are never returned raw to the client.

### 6.2 Endpoints

#### `GET /api/consultations`

- **Caller:** any authenticated user.
- **Query:** `select("*").order("scheduled_at", { ascending: true })` through the RLS-scoped client.
- **Result:** `{ data: Consultation[] }`. A student receives only their own rows; an admin receives all rows (the admin select policy is additive to their own-row policy).

#### `POST /api/consultations`

- **Caller:** any authenticated user (student or admin booking for themselves).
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

#### `PATCH /api/consultations/:id`

- **Caller:** the student who owns the row. Admins can call it only for their own bookings; for another student's row they get `403`.
- **Path param:** UUID validated by `idParamSchema`; malformed IDs return `404` before hitting Postgres (preventing cast errors).
- **Body:** strict object accepting **exactly one** of:

  | Shape | Meaning |
  | --- | --- |
  | `{ "scheduledAt": "<ISO instant>" }` | Reschedule. Must be in the future. Sets `scheduled_at` and `status = "scheduled"`. |
  | `{ "status": "completed" }` | Mark complete. |
  | `{ "status": "scheduled" }` | Mark incomplete / reopen. |
  | `{ "status": "cancelled" }` | Cancel. Terminal. |

- **Processing order:**
  1. Validate auth, UUID and body → `401` / `404` / `422`.
  2. Future check for reschedules → `422`.
  3. Read `id, student_id, status` through RLS. Missing → `404`; `student_id !== user.id` → `403` (covers admins viewing all rows); `status === "cancelled"` → `409`.
  4. `update(...)` with `.eq("id", id).eq("student_id", user.id).neq("status", "cancelled")` and `.select("*").maybeSingle()`. A zero-row result caused by a race → `409`.
- **Supabase query order:** `.update(...)` sends a `PATCH` with `Prefer: return=representation`; `updated_at` is bumped by the database trigger.
- **Result:** `200` with `{ data: Consultation }` containing the updated row.

### 6.3 Why this split for reads

The dashboard, booking prefill and admin register are Server Components that query Supabase directly during the request. This avoids a server-to-self HTTP fetch, keeps initial HTML complete and lets the same server client enforce RLS. `GET /api/consultations` exposes the read surface for API consumers and automated checks; it is intentionally RLS-shaped (student = own, admin = all), while pages that need a particular view add filters (`eq("student_id", user.id)` on the student dashboard and prefill).

---

## 7. Frontend architecture

### 7.1 Routes

| Route | Access | Rendering | Notes |
| --- | --- | --- | --- |
| `/` | Public; redirects signed-in users to `/dashboard` | Server Component | Landing page (hero, three-step cards, closing CTA, footer) with a live HTML preview of the dashboard. |
| `/login` | Signed-out; signed-in users redirect to `/dashboard` | Server Component + `LoginForm` client | Server Action `signInAction` via `useActionState`. |
| `/signup` | Signed-out; signed-in users redirect to `/dashboard` | Server Component + `SignupForm` client | Handles both immediate-session signup (local) and email-confirmation-required signup (`?status=check-email` panel). |
| `/auth/callback` | Public (email link) | Route Handler | PKCE `code` → session; redirects to sanitised `next` (default `/dashboard`). |
| `/dashboard` | Authenticated | Server Component shell + client action controls | Own consultations only; summary counts; empty state; cards call API and `router.refresh()`. |
| `/consultations/new` | Authenticated | Server Component + `BookingForm` client | Prefills first/last name from the caller's latest booking, client + server validation, redirects to `/dashboard` on success. |
| `/admin` | Admin only | Server Component page | Calls `requireAdmin()`; read-only register; non-admins redirected to `/dashboard`. |
| `/api/consultations`, `/api/consultations/[id]` | Authenticated via cookies | Route Handlers | See API contract. |

### 7.2 Server/Client boundary

- **Default to Server Components.** Layout, pages, summaries, table markup and static content do not ship client JS beyond the interactive shells.
- **Client Components only where interaction requires state:** auth forms, mobile navigation sheet (`AppNav`), booking form, and `ConsultationCard` (dialogs, pending states, toasts). `LocalDateTime`/`LocalDateBadge` are tiny client components that render a deterministic UTC value during SSR/hydration and switch to the browser's locale/timezone once hydrated (`useSyncExternalStore`).
- **Mutations:** client forms and card actions call the typed fetch wrapper in `lib/consultations/client.ts` (same-origin credentials, JSON). On success they show a Sonner toast and call `router.refresh()` so the Server Component re-runs its RLS-scoped queries and re-sorts/re-counts. On failure, field errors render under their fields and the first invalid field receives focus; general failures appear in a `role="alert"` block or a toast. Dialog actions distinguish `conflict`/`not_found` (close, toast, refresh) from field errors (stay open, show message).
- **Auth mutations:** Server Actions with `useActionState`; controlled inputs preserve typed values when an action returns an error state. Buttons show spinner + pending text and disable while pending.
- **`proxy.ts`:** Next 16's renamed middleware; matcher skips `_next/static`, `_next/image` and static image files (including the `app/icon.svg` favicon). Every page, auth route and Route Handler passes through session refresh.

### 7.3 Design system (shadcn/ui + Contour's visual language)

| Role | Value / token | Usage |
| --- | --- | --- |
| Ground | `#fff9f1` (`--background`) | Page canvas, warm cream. |
| Surface | `#ffffff` (`--card`/`--popover`), `#f4ece1` (`--muted`/`brand-sand`) | Cards, sidebar cards, chips, table header. |
| Ink | `#0c3166` (`--foreground`/`brand-navy`) | Headings, body ink, dark bands, sidebar active state. |
| Primary action | `#dcff3f` (`--primary`/`brand-lime`) with navy label | One filled action per view: "Book consultation", "Sign in", "Create account", "Save new time", confirm buttons in dialogs. |
| Accent / links | `#4d65ff` focus ring, `#2b45d9` link text, `#bdd8ff` highlight block, `#edf2ff` secondary button | Focus rings, inline links, headline highlight, soft-blue "Mark complete" / schedule tiles. |
| Status tones | Scheduled: soft sky + navy; Completed: lime tint + navy; Cancelled: sand + brown-red | `StatusBadge` and date badge tones. |
| Typography | Manrope (variable, `next/font/google`), weight 800 display headings, 600–700 titles/buttons, 400–500 body | `app/layout.tsx`, `app/globals.css`, Tailwind's font-heading/sans variables. |
| Radius | `--radius: 1rem` | shadcn components scale from this; cards use `rounded-[1.6rem]`–`[2rem]`, inputs `rounded-xl`, buttons pill (`rounded-full`). |

- **shadcn/ui** (`components.json`, `radix-nova` style) provides the primitives: `button`, `input`, `label`, `textarea`, `dialog`, `alert-dialog`, `sheet`, `table`, `skeleton`, `sonner`. Generated source lives in `components/ui`; `components/ui/button.tsx` was restyled once (pill shape, sizes, variants, lime primary, brand focus ring) so every button shares one system. Unused generated components were removed.
- **Landing page** applies the public Contour site's composition cues: pill navigation cluster, oversized tightly tracked navy headline with a blue highlight block behind a keyword, pill CTA pair, a live product mock in the hero rather than stock imagery, a three-card "how it works" row, a deep-navy closing band, and a factual footer. Copy is plain and avoids invented statistics, testimonials or claims.
- **Auth pages** use a split composition: a navy panel with the highlight headline and capability checklist beside a white form card. On smaller screens the navy panel is hidden and the form leads under the brand header.
- **App shell:** a 272px white sidebar on large screens (workspace links, optional Administration section for admins, user/role card, sign-out) and a sticky top bar with a left Sheet menu under `lg`. Main content is capped at `max-w-5xl` and uses a consistent 1.5rem/2rem card language.
- **Brand artwork:** the "contour" wordmark with three contour lines is original demo artwork and does not copy or hot-link production Contour assets. It lives in `components/brand/logo.tsx` and `app/icon.svg`.
- **Motion:** one-time hero/card entrance animation (`enter-rise`), card hover elevation/shadow, button press translation and the rotating brand mark. No scroll-jacking, parallax, carousels or auto-rotating content. `prefers-reduced-motion` disables entrance/float animations and shortens transitions. The floating Next.js dev indicator visible in development is not part of the app.
- **Accessibility:** semantic landmarks and heading order; visible labels for all fields; errors rendered under fields and linked with `aria-describedby` + `aria-invalid`; first invalid field focused on submit; `role="alert"` for form-level failures; `aria-current="page"` on the active sidebar link; Radix dialogs provide focus trapping, escape handling and accessible titles/descriptions; visible `:focus-visible` rings; skip link on the landing page; status badges include text (not colour alone); empty states and buttons use descriptive labels.

---

## 8. Security analysis

### 8.1 Session and auth flows

- **Password sign-in/sign-up** run server-side via Supabase Auth. `@supabase/ssr` stores the session in cookies through `getAll`/`setAll`.
- **Token verification:** `getClaims()` decodes the JWT, checks expiry, verifies asymmetric signatures locally via JWKS, and for symmetric keys calls Auth's `getUser()` (network) before trusting claims. `getSession()` is never used for authorization.
- **Proxy refresh:** `lib/supabase/proxy.ts` creates a request-scoped client, calls `getClaims()` immediately (no other work between client creation and the call, avoiding competing refresh-token rotations), mutates the request cookies and copies refreshed cookies + cache headers onto one returned `NextResponse`. `setAll` forwards cache headers from `@supabase/ssr` to prevent shared caches serving a refreshed session cookie to another user.
- **Server Components** call `cookies().set` only opportunistically and swallow the error when Next forbids cookie writes outside actions/route handlers; the proxy is the reliable refresh path.
- **Auth callback hardening:** `/auth/callback` validates `next` via `safeNextPath` and redirects to `/login?error=confirmation` with a generic message when the code is missing or the exchange fails.
- **Sign-out** is a Server Action; `supabase.auth.signOut()` clears cookies and redirects to `/`. If the Auth server sign-out fails, the action falls back to a local-scope sign-out so stale cookies are not left behind.

### 8.2 Authorization

- No page or API relies on the proxy for authz. The `(app)` layout calls `requireProfile()`; the `/admin` page calls `requireAdmin()`; API handlers call `requireApiContext()`. Each reads claims and loads the profile from the database per request.
- Client-supplied ownership fields are never trusted: `POST` takes `student_id` from the verified user; `PATCH` scopes both read and write by the session user and re-verifies ownership/state.
- RLS, column grants and triggers enforce the same rules at the database boundary (Section 4), so bypassing the Next.js API and calling PostgREST directly with a user's JWT does not grant cross-tenant, role, column or terminal-state writes.
- There is no server-side admin client; only the publishable key and per-request user cookies are used at runtime.
- Secrets: only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are needed. A service-role/secret key is not used or documented as an app env var. `.env*` is gitignored except `.env.example`; `.env.local` is never committed.

### 8.3 CSRF and browser boundaries

- Supabase SSR cookies default to `SameSite=Lax` in local/hosted setups, and API mutation requests use `Content-Type: application/json`, so a cross-site HTML form cannot trigger a JSON `POST`/`PATCH`. Server Actions have Next's built-in origin checks. CORS is not enabled on the Route Handlers.
- `next.config.ts` sets no wildcard image domains or remote patterns; the app ships local SVG icons only.

### 8.4 Logging and error handling

- Server logs record generic operation + Supabase error code/message for failed queries and auth operations; passwords, tokens and full sessions are never logged.
- Auth errors return friendly, mapped messages. API errors return stable codes/messages without raw Postgres/PostgREST details.
- `app/(app)/error.tsx` provides a reset action for unexpected render/data failures; `app/not-found.tsx` handles unknown routes.

### 8.5 Known limitations

- **No rate limiting / CAPTCHA** on auth or API routes; Supabase Auth has built-in protections, but a production deployment should add rate limits.
- **No CSRF token on API Route Handlers**; reliance is on SameSite cookies + JSON-only request bodies. Additional origin checking could be added cheaply.
- **Local seed writes Auth internals** — local only, not part of migrations/runtime.
- **Consultation business rules not fully in DB** — the future-time rule is API-only (Section 5.2), and cross-consultation constraints like double-booking or availability do not exist.
- **No audit trail** beyond `created_at`/`updated_at`; no record of who cancelled or status history.

---

## 9. Architecture decisions (ADRs)

### ADR-001 — Use Supabase Auth; do not add Better Auth

- **Decision:** Authentication is Supabase Auth with `@supabase/ssr` and `@supabase/supabase-js`.
- **Context:** The brief lists `supabase-ssr`, Postgres and the official `with-supabase` starter, and explicitly permits that template's auth actions. Better Auth was considered as a bonus library.
- **Rationale:** `@supabase/ssr` is built for Supabase Auth cookies. With Better Auth, auth would be detached from Supabase: PostgREST requests would not carry Supabase-verified user JWTs unless a custom JWT/JWKS bridge were added, leaving RLS without `auth.uid()` or forcing direct Postgres access. That adds integration risk without helping any deliverable.
- **Consequences:** `supabase-ssr` does its intended job; RLS works end-to-end; auth flows match the template pattern the brief allows. Swapping to Better Auth later would mean replacing the auth provider and reworking the RLS context, not a drop-in change.

### ADR-002 — No Drizzle ORM; SQL migrations + generated TypeScript types

- **Decision:** Use `supabase-js` for data access, SQL migrations for schema, and generated-style TypeScript types (`lib/supabase/database.types.ts`, refreshable with `pnpm db:types`).
- **Rationale:** Drizzle uses a direct Postgres connection and bypasses PostgREST/RLS unless JWT/role context is recreated manually inside every transaction. Running Drizzle alongside `supabase-js` would create two access paths with different security semantics. RLS policies, triggers and security-definer functions are SQL anyway; the schema is small (two tables, two enums).
- **Consequences:** One data path and one authorization model; Supabase CLI migrations are executable artifacts; TypeScript stays typed via the `Database` generic. If the domain grew complex enough to need an ORM, Drizzle could be introduced on a separate trusted server path with its own RLS-aware context, not mixed into the client-facing path.

### ADR-003 — REST Route Handlers for consultations; Server Actions only for auth

- **Decision:** Booking, marking complete/incomplete, rescheduling and cancelling use `app/api/consultations/**` Route Handlers with JSON and a consistent error envelope. Sign in/up/out remain Server Actions.
- **Rationale:** The brief prefers APIs over Server Actions and allows template auth actions. A REST surface makes behaviour testable with curl/browser fetch, gives clear status codes (notably `403` vs `404` vs `409`), and avoids duplicating validation across actions.
- **Consequences:** After mutations, client components call `router.refresh()` to re-render Server Components. Initial page reads remain Server Component queries rather than self-fetches; `GET /api/consultations` exists for API symmetry.

### ADR-004 — Roles in `profiles`; trigger-hardcoded student default; RLS + column grants + read-only admin policy

- **Decision:** Store roles in a profile table, force new users to `student` in a `security definer` trigger, manage promotion only via trusted SQL, expose `is_admin()` for RLS, and grant clients only the columns they need.
- **Rationale:** User-editable metadata and client-writable role columns are classic privilege-escalation paths. Relying only on UI checks would let direct PostgREST clients edit fields or statuses they should not control. RLS plus column grants provides defense in depth and makes "admin is read-only" a database fact.
- **Consequences:** Profiles are intentionally not user-editable; admin promotion is an operational SQL step; admin views share policies with student views via permissive OR semantics. Admin accounts can still own personal student bookings; the dashboard filters by owner while the admin register reads all.

### ADR-005 — Status enum with terminal cancellation; no deletes

- **Decision:** Model consultation state as `scheduled | completed | cancelled`; cancellation sets a status and is terminal; reschedule reopens the row as `scheduled`.
- **Rationale:** Complete/incomplete is naturally a two-way toggle between `scheduled` and `completed`. Keeping cancelled rows preserves history for both students and the admin register; hard deletes would erase records from the admin view. Enforcing terminal cancellation in RLS keeps direct PostgREST calls consistent with the API.
- **Consequences:** Students cannot restore a cancelled consultation or edit a past state—they book a new one. There is no separate "incomplete" status; "incomplete" is the UI action that returns a completed row to `scheduled`. A `completed` row can be cancelled or rescheduled (which reopens it) until cancelled.

### ADR-006 — Pin Next.js 16.5.3; disable Cache Components

- **Decision:** Use Next.js 16.5.3 (within the allowed v15/v16 range) with the App Router, React 19 and `proxy.ts`; explicitly set `cacheComponents: false` (and omit `partialPrefetching`).
- **Rationale:** The scaffold defaulted to floating `latest` plus Cache Components. The brief requires v15/v16, so the major is pinned. Every meaningful route reads cookies/user data or performs mutations; partial prerendering shells around authenticated UI provide little benefit here and add Suspense/cache-lifetime rules that are easy to get wrong for auth pages. The proxy/cookie refresh pattern and dynamic auth pages are simpler and predictable with request-scoped rendering.
- **Consequences:** Pages are dynamic per request (as shown by the build route table). If the app later adds mostly public cached content, Cache Components can be enabled incrementally with private caches and Suspense boundaries.

### ADR-007 — shadcn/ui + Contour design language

- **Decision:** Use shadcn/ui as the component foundation and apply the visual language of the public Contour Education site (cream, navy, lime primary, blue highlight, pill buttons, Manrope, rounded cards).
- **Rationale:** The brief encourages shadcn/ui; the user asked to follow Contour's design language; using local component source avoids writing a design system from scratch while keeping the brand feel. The landing hero shows the product itself as live HTML rather than copied photography or invented proof.
- **Consequences:** Styling changes happen through tokens and the handful of wrappers, not per-page CSS. The brand mark is original demo artwork, not the production logo; no external assets are loaded.

### ADR-008 — pnpm + pinned tooling

- **Decision:** Use pnpm (`packageManager: pnpm@12.23.0`), pin `next@16.5.3`, `eslint-config-next@16.5.3`, `typescript`, and keep the Supabase CLI (`3.6.0`) as a dev dependency with `db:*` scripts.
- **Rationale:** Reproducible installs and CLI behavior across machines; the CLI's v3 config format (`config.jsonc`) is matched by the pinned dev dependency. `engines.node >= 20.9.0` documents Next 16's minimum.
- **Consequences:** Contributors should use pnpm; the lockfile is committed.

---

## 10. Operations and deployment

### 10.1 Environment variables

| Variable | Exposure | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser + server (public) | Local `http://127.0.0.1:54321` or `https://<ref>.supabase.co`. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser + server (public) | Local publishable/anon key or hosted publishable key. Never use a secret/service-role key here. |

No other runtime env vars are required. The email-confirmation redirect origin is read from the request `Origin` header in `signUpAction`, with a `http://localhost:3000` fallback.

### 10.2 Local stack

- `supabase/config.jsonc`: `project_id: contour-mini-lms`, API port `54321`, DB port `54322`, Studio `54323`, local SMTP/Inbucket `54324`, Auth `site_url: http://localhost:3000`, additional redirect URLs for `localhost:3000/**` and `127.0.0.1:3000/**`, `enable_confirmations: false`, seed path `./seed.sql`.
- `supabase start` starts containers; `supabase db reset` drops and recreates the local database from `supabase/migrations` then runs `supabase/seed.sql`.
- `supabase test db` (`pnpm db:test`) runs the pgTAP suite in `supabase/tests/`.
- Studio at `http://127.0.0.1:54323` can inspect tables, policies and SQL results. The demo seed passwords are local-only.

### 10.3 Hosted deployment checklist

1. Create a Supabase project; apply `supabase/migrations/20261218000000_init_mini_lms.sql` (e.g. `supabase db push --remote`). Never include `seed.sql` on hosted/shared projects.
2. Set Auth Site URL to the deployed origin and add `/auth/callback` to the Redirect URLs.
3. Configure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` on the hosting platform.
4. If email confirmation is on, confirm the Site URL/Redirect URLs make the default email confirmation link return through `/auth/callback` (PKCE).
5. Sign up the first admin through the UI and promote them with the SQL update against `public.profiles` in the SQL editor.

### 10.4 Change workflow

- Schema changes: add a new timestamped SQL file in `supabase/migrations/`; update `supabase/tests/`; run `pnpm db:reset` and `pnpm db:test`; run `pnpm db:types` to refresh `lib/supabase/database.types.ts`; update documentation and tests.
- App changes: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`; with the local stack running, `pnpm db:test`; smoke-test the flows in Section 11.4.

---

## 11. Verification and testing strategy

### 11.1 Automated tests (Vitest — 172 tests across 13 files)

| Test file(s) | Coverage |
| --- | --- |
| `app/api/consultations/route.test.ts`, `app/api/consultations/[id]/route.test.ts` | Route Handlers against an in-memory query-builder double: unauthenticated short-circuit, malformed JSON `400`, validation `422` (missing/blank/overlong fields, unknown or owner fields, timezone-less dates, missing status, both/neither PATCH fields), check-constraint `23514` → `422`, database errors → generic `500` with logging, no-store/Vary headers, session-derived owner, lookup/update filters, admin/non-owner `403`, missing/malformed IDs `404`, terminal cancellation `409`, conditional-update race `409`, and the full complete → incomplete → cancel → conflict lifecycle plus reschedule reopening as `scheduled` and UTC normalisation. |
| `lib/auth/actions.test.ts` | Auth Server Actions: missing/invalid fields, email trimming/lower-casing, message mapping for invalid credentials, unconfirmed email, existing account, weak password, rate limits, disabled sign-ups, network and unknown errors; PKCE redirect origin + localhost fallback; immediate-session vs check-email outcomes; sign-out local-scope fallback. |
| `lib/auth/session.test.ts`, `lib/api/session.test.ts` | Verified-claims parsing and null cases, profile loading/errors/missing profile, `requireProfile`/`requireAdmin`/`requireApiContext` redirects and JSON 401/500 responses. |
| `app/auth/callback/route.test.ts` | Missing code, successful exchange, safe relative `next` with query string, origin preservation, unsafe redirect targets (absolute, protocol-relative, backslash, `javascript:`), failed exchange logging and error redirect. |
| `lib/supabase/server.test.ts`, `lib/supabase/proxy.test.ts` | Server client cookie adapter (`getAll`, `setAll`, swallowed write failures in Server Components, missing env error) and proxy session refresh (claims call, refreshed cookies on response/request, repeated `setAll`, cache headers, missing env error). |
| `lib/consultations/client.test.ts` | Fetch wrapper: POST/PATCH shape, same-origin credentials, URL encoding, error envelope propagation, malformed/non-JSON/primitive payloads, 204/empty responses and network failures. |
| `lib/consultations/validation.test.ts` | Trimming and UTC normalisation (positive and negative offsets), blank/length boundaries, missing/non-string values, invalid calendar/clock/offset inputs, strict unknown-field rejection, single-field PATCH payloads, status enum, exact-now/past/future-instant boundary, UUID param validation, `zodFieldErrors` grouping (shared field + root-level) and `firstFieldError`. |
| `lib/consultations/format.test.ts`, `lib/consultations/sort.test.ts`, `lib/auth/redirect.test.ts` | Locale/timezone formatting including day-boundary timezones and invalid placeholders, `datetime-local` ↔ UTC round trips/padding/invalid input, dashboard ordering and non-mutation, status counts, same-origin redirect sanitisation. |

### 11.2 Database tests (pgTAP — 37 assertions)

`supabase/tests/consultations_rls.test.sql` runs in a rolled-back transaction with isolated fixture UUIDs and is executed with `pnpm db:test` against the running local stack. It asserts:

- trigger-created student profiles (even when Auth metadata claims `admin`), function execute privileges for `authenticated`/`anon`;
- student own-row isolation, profile self-only reads, `is_admin()` false/true, and cross-student read/update denial;
- column-level restrictions on `UPDATE` (names, owner) and `INSERT` (custom id, forged status, forged owner), default `scheduled` status, and no delete privilege;
- complete → incomplete + reschedule → cancel transitions, terminal cancellation for status and time changes, and blocked self-promotion/profile inserts;
- admin read-all, own-profile-only reads, blocked admin update/delete/insert for a student, anonymous denial on tables and `is_admin()`, and postcondition checks that blocked writes changed nothing.

The suite was verified against a clean PostgreSQL 17 instance with pgTAP loaded.

### 11.3 Checks

- `pnpm lint` — ESLint (flat config, Next core-web-vitals + TypeScript).
- `pnpm typecheck` — `next typegen` + `tsc --noEmit` against the checked-in `Database` types and Next 16 route types.
- `pnpm test` — Vitest suite above.
- `pnpm build` — production compile; the route table should show dynamic routes for `/`, auth pages, protected pages, the API Route Handlers and `/auth/callback`, dynamic `/login` and `/signup`, static `/_not-found` and `/icon.svg`, and a Proxy entry. The build works without `.env.local` because the server client reads `cookies()` before checking env (so Next detects request-scoped routes); runtime still requires the Supabase env variables.
- `pnpm db:test` — pgTAP suite above (requires the local Supabase stack).
- `pnpm db:reset` — applies migration + load seed; required for manual checks.

### 11.4 End-to-end checks to run against local Supabase

1. `pnpm db:reset` (migrations + seed complete without error).
2. Sign up a new account → empty dashboard, role Student, no admin link.
3. As Mia: create a booking via the form (success toast, row appears, summary increments); mark complete/incomplete; reschedule to a future time; cancel and confirm actions disappear.
4. As Leo in a separate browser session: only Leo's bookings are listed; `/admin` redirects to `/dashboard`; a direct `PATCH` to Mia's booking returns `404`.
5. As Admin: `/admin` lists all bookings and counts; no edit/cancel controls; API `PATCH` on another student's booking returns `403`; `GET /api/consultations` returns all rows.
6. Sign out clears cookies; `/dashboard` and `/admin` redirect to `/login`; `/api/consultations` returns `401`.
7. Validation: empty fields show field errors and focus the first invalid field; past datetime is rejected; mismatched signup passwords show under Confirm password; wrong credentials show the mapped error.
8. Responsive: 390px dashboard cards stack cleanly, mobile Sheet navigation opens/closes, dialogs fit, no horizontal overflow.

---

## 12. Assumptions, limitations and future work

### Assumptions

- Single-tenant use by Contour students and administrators; no organisations, locations or tutor entities are modelled.
- "Admin" is a system-wide role; there are no finer-grained permissions.
- A consultation is identified by the four booking fields plus ownership, status and timestamps; no tutor assignment, subject, duration, location or price is required.
- The student's browser clock is reasonably accurate; the API is the authority for "future".
- The landing page and brand lockup are a demonstration shell for the mini-LMS; the official Contour site remains the source of truth for public marketing content and legal pages.

### Limitations

- Lists are unpaginated and unfiltered (PostgREST default 1,000-row cap).
- No availability calendar, timezone selection in the UI (browser timezone is used), reminders, notifications, or calendar integration.
- No password reset/change, email change, MFA or account deletion UI.
- No optimistic concurrency/version column; concurrent edits resolve by last write with a refresh after conflicts.
- Future-time validation is API-level only; status/ownership/terminal-state rules are enforced in the database as well.
- Email confirmation behavior differs between local config (off) and hosted default (on); both code paths exist but only the local immediate-session path was exercised in development without a hosted project.

### Future work

- Add Playwright browser E2E tests (including real Supabase Auth email confirmation) and run Vitest + pgTAP in CI.
- Add pagination, status filters and search to the admin register; add student filters for history vs upcoming.
- Add availability/slot validation and transactional booking rules; store consultation history/audit events.
- Add password recovery and account settings.
- If public marketing content grows, adopt Cache Components for static sections and add structured error monitoring.

---

## 13. Repository map

```text
app/
  layout.tsx, globals.css, page.tsx, not-found.tsx, icon.svg
  (auth)/login/page.tsx, (auth)/signup/page.tsx
  (app)/layout.tsx, (app)/loading.tsx, (app)/error.tsx
  (app)/dashboard/page.tsx
  (app)/consultations/new/page.tsx
  (app)/admin/page.tsx
  auth/callback/route.ts
  api/consultations/route.ts, api/consultations/[id]/route.ts
  (colocated *.test.ts suites for routes, auth callback, actions and lib modules)
components/
  app/app-nav.tsx
  auth/auth-shell.tsx, login-form.tsx, signup-form.tsx
  brand/logo.tsx
  consultations/booking-form.tsx, consultation-card.tsx, local-date-time.tsx, status-badge.tsx
  ui/* (shadcn/ui: alert-dialog, button, dialog, input, label, sheet, skeleton, sonner, table, textarea)
lib/
  api/http.ts, api/session.ts
  auth/actions.ts, auth/redirect.ts, auth/session.ts
  consultations/client.ts, format.ts, presentation.ts, sort.ts, types.ts, validation.ts
  supabase/proxy.ts, server.ts, database.types.ts
  utils.ts
proxy.ts
supabase/
  config.jsonc, seed.sql, migrations/20261218000000_init_mini_lms.sql
  tests/consultations_rls.test.sql
tests/helpers/ (fixtures, server-only stub, in-memory query-builder double)
docs/architecture.md
README.md
```
