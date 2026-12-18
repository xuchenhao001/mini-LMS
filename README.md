# Contour Learning Hub — Mini-LMS

A full-stack consultation booking and management mini-LMS built for the Contour Education technical task. Students can sign up, book consultations, mark them complete or incomplete, reschedule them and cancel them. Users with an **Admin** role get a read-only register of every consultation across the system.

**Stack:** Next.js 16 (App Router) · TypeScript · Supabase (Postgres, Auth, `supabase-js`, `supabase-ssr`, CLI) · shadcn/ui · Tailwind CSS v4 · Zod · pnpm.

For the visual language, tokens, components, page patterns, UX writing and accessibility rules, see [`DESIGN.md`](DESIGN.md). For the system design, data model, RLS matrix, API contract and decision log, see [`docs/architecture.md`](docs/architecture.md).

---

## Features

- **Authentication:** email + password sign up, sign in and sign out using Supabase Auth and cookie-backed sessions through `@supabase/ssr`, with a PKCE `/auth/callback` handler for email-confirmation links. Session cookies are `HttpOnly` and `Secure` in production (the app has no browser-side Supabase client), and the email-confirmation origin comes from `NEXT_PUBLIC_SITE_URL` when configured.
- **Student dashboard:** lists only the signed-in student's consultations (20 per page, ordered with upcoming scheduled bookings first), with SQL aggregate summary counts. Each active booking has:
  - **Mark complete / Mark incomplete** (toggles between `completed` and `scheduled`).
  - **Reschedule** (dialog with the same composed shadcn date-time picker used on the booking form; policy-validated).
  - **Add to calendar** (downloads an RFC 5545 `.ics` file for the booking).
  - **Cancel** (confirmation dialog; leaves the booking in history as `cancelled`).
- **Booking form:** first name, last name, reason for consultation and date/time. The date/time field is a composed shadcn `Popover` + `Calendar` + time-slot picker (no native `datetime-local` input), shows the studio timezone and only enables slots that satisfy the scheduling policy: `Australia/Melbourne` by default, Mon–Sat 08:00–20:00, 60-minute consultations, 60-minute minimum notice, 180-day horizon and no overlapping active booking for the same student. Names are prefilled from the student's latest booking.
- **Pre-booking brief assistant (`Check my brief`):** on the booking form, an optional button reviews the student's draft reason before they submit. It shows a deterministic checklist, official source links from a curated knowledge base, and (when `OPENROUTER_API_KEY` is configured) an AI restatement, practical suggestions, clarifying questions and an editable "Suggested wording" draft the student can apply to the reason field. It never submits or blocks the booking. The model (`nvidia/nemotron-3.5-super-vl:free` via OpenRouter by default, with hidden reasoning disabled so its token budget goes to the JSON answer) runs server-side with structured JSON output, and links are always resolved from the curated official-docs table — the model only cites source numbers, never URLs. Without a key, when the model errors, or when output fails validation, the panel degrades to the checklist plus official sources. Responses stream as NDJSON, are rate-limited per user (20 brief checks and 60 feedback clicks per hourly window), and thumbs up/down feedback records only the rating, mode and cited doc slugs (never the brief text). See [Brief assistant demo examples](#brief-assistant-demo-examples) for worked inputs and panel outputs.
- **Admin register (`/admin`):** a paginated, read-only register of every consultation (20 per page) with SQL aggregate summary counts, student names and IDs, reasons, scheduled times and statuses. Non-admins are redirected; admins have no API or database write policy for other students' consultations.
- **Roles in the database:** `profiles.role` is a Postgres enum (`student` | `admin`). A trigger creates every new user as a student and ignores role values in user metadata. There is no self-promotion path.
- **Database migrations and RLS:** `20261218000000_init_mini_lms.sql` creates enums, tables, constraints, indexes, triggers, functions, least-privilege grants and Row Level Security policies; `20261218000100_pagination_counts_rules.sql` adds the admin aggregate-count and paged student-list functions, the database future-time trigger, the rate-limit table/function and the prefill index; `20261218000200_student_dashboard_counts.sql` adds the own-rows-only student dashboard count aggregate; `20261219000000_scheduling_contract.sql` adds the single-row `scheduling_settings` policy, `consultations.time_zone` / `duration_minutes`, `enforce_consultation_policy()` (notice, horizon, opening hours, timezone, duration and per-student overlap), and the `booking_idempotency_keys` table/RPCs. Local seed data is included separately.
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

Optionally set `OPENROUTER_API_KEY` to turn on the AI half of the pre-booking brief assistant (see `.env.example`). It is a **server-only** secret — never prefix it with `NEXT_PUBLIC_`. The default model is `nvidia/nemotron-3.5-super-vl:free`; override it with `OPENROUTER_MODEL` (and `OPENROUTER_BASE_URL` for a gateway) if needed. Without a key the booking form still works and the assistant shows its checklist and official sources (fallback mode).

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
4. Before submitting, optionally click **Check my brief** under the reason field to open the inline **Brief check** panel (checklist, official sources and, with `OPENROUTER_API_KEY` set, AI suggestions and an editable draft). **Use this wording** fills the reason field; the check never submits or blocks the booking. See [Brief assistant demo examples](#brief-assistant-demo-examples).
5. Use the buttons on each active booking card:
   - **Mark complete** sets status to `completed`. **Mark incomplete** sets it back to `scheduled`.
   - **Reschedule** opens a dialog with a date/time picker. The new time must be in the future; saving sets status to `scheduled` (so rescheduling a completed booking reopens it).
   - **Cancel** asks for confirmation, then sets status to `cancelled`. Cancelled bookings stay in the list as history and have no further actions.
6. Sign in as an admin and open **All consultations** from the sidebar. The register is read-only and paged 20 rows at a time; summary counts cover every consultation. There are no edit, reschedule or cancel controls, and the API/database reject admin writes to other students' rows.
7. **Sign out** clears the Supabase session cookies and returns to the landing page.

Times are stored as UTC `timestamptz` instants alongside the IANA booking timezone (`time_zone`) and `duration_minutes`. The date-time picker works on a wall-clock `YYYY-MM-DDTHH:mm` value in that timezone; the API resolves it to UTC with a DST-aware converter (nonexistent local times are rejected, repeated fall-back times resolve to the earlier occurrence) and applies the scheduling policy before inserting. Display always passes the stored booking timezone explicitly to `Intl` and uses a deterministic Australian English locale on server and client — there is no UTC fallback swap or reliance on the viewer's device timezone. See [`docs/adr/0001-scheduling-contract.md`](docs/adr/0001-scheduling-contract.md) and [`docs/adr/0002-date-time-picker-and-forms.md`](docs/adr/0002-date-time-picker-and-forms.md), and the OpenAPI contract in [`docs/openapi.yaml`](docs/openapi.yaml).

### Brief assistant demo examples

Type a draft reason on `/consultations/new` and select **Check my brief**. The inline **Brief check** panel always shows the deterministic **Make your brief stronger** checklist and any matched **Official sources**. With `OPENROUTER_API_KEY` set it also adds **What we understood** (streamed), **Suggestions**, **Helpful to mention** and **Suggested wording** with **Use this wording**. Without a key, or when the free model fails, times out or returns invalid output, the checklist and matched sources still render with the fallback notice. Model wording varies between runs; the outputs below are illustrative and abridged from local runs with `nvidia/nemotron-3.5-super-vl:free`.

| Draft brief | Result |
| --- | --- |
| `help pls` | Three checklist gaps, clarifying questions, no matching official sources |
| Detailed VCE Maths Methods brief | All four checklist items done, four VCAA maths sources, streamed summary with `[n]` citations and an editable draft |
| UCAT Decision Making timing brief | All four checklist items done, three UCAT ANZ sources, pacing suggestions and an editable draft |
| VCE English text response brief (fallback run) | Checklist, one matched VCAA English source and the fallback notice when the model was unavailable |

#### 1. Detailed VCE Maths Methods brief (AI mode)

**Brief**

> VCE Maths Methods 1/2 — I'm stuck on chain rule and integration by parts. I tried the textbook questions and keep getting the quotient rule wrong. I want to work through a few examples before my SAC.

**Panel output**

- **Checklist:** Done — names a subject or course; describes a specific topic or task; says what you want from the session; shares what you've tried or where you're stuck.
- **What we understood** (streamed): "The student needs help with VCE Maths Methods Units 1/2 calculus topics, including the chain rule, integration by parts and quotient rule, ahead of a SAC. [1] [3]"
- **Suggestions:** Name the exact textbook questions or examples you found difficult. · Bring your working so the tutor can see where errors occur. · Ask for step-by-step examples before attempting similar SAC-style questions.
- **Helpful to mention:** Which specific textbook questions or examples have you tried? · Have you covered integration by parts in class yet, or is it new to you? · What date is your SAC and how long is it?
- **Suggested wording:** "I am studying VCE Mathematical Methods Units 1 and 2. I am stuck on the chain rule, integration by parts and the quotient rule. I have tried textbook questions but keep making mistakes with the quotient rule. I would like to work through several examples with a tutor before my upcoming SAC." → **Use this wording** fills the reason field and the button becomes **Added to your brief**; the wording stays editable.
- **Official sources:** `[1]` VCE Mathematical Methods · `[2]` VCE General Mathematics · `[3]` VCE Mathematical Methods examinations and reports · `[4]` VCE Specialist Mathematics (all VCAA, reviewed 19 Dec 2026). The `[1]` and `[3]` markers in the summary link to the same URLs as the matching source cards.

#### 2. UCAT Decision Making timing brief (AI mode)

**Brief**

> UCAT decision making timing — I keep running out of time on Decision Making questions. I've been using the official question bank and want a pacing strategy before test day.

**Panel output**

- **Checklist:** Done — all four items (subject, specific topic, session goal, what you've tried: using the official question bank).
- **What we understood:** "You want a pacing strategy for UCAT ANZ Decision Making because you run out of time while using the official question bank. [1][2] You plan to practise under timed conditions before test day. [1]"
- **Suggestions:** Note which Decision Making question types slow you down most. · Practise full Decision Making sets under timed conditions on a desktop. · Review answer explanations after each timed set to adjust your pacing.
- **Helpful to mention:** Which Decision Making question types are taking the longest? · How much time do you typically have left at the end of the subtest?
- **Suggested wording:** "I keep running out of time on UCAT ANZ Decision Making questions. I have been using the official question bank and want a pacing strategy before test day. I would like help with timing and which question types to prioritise."
- **Official sources:** `[1]` UCAT ANZ question banks and practice tests · `[2]` UCAT ANZ test format · `[3]` UCAT ANZ question tutorials (UCAT ANZ Consortium, reviewed 19 Dec 2026).

#### 3. Vague brief — `help pls` (AI mode)

**Panel output**

- **Checklist:** Done — says what you want from the session. To add — add the subject or course; name the topic or task; mention what you've tried or where you're stuck.
- **What we understood:** "The student has asked for help but has not specified what they need support with."
- **Suggestions:** State the subject or topic you need help with. · Mention your year level and any upcoming assessments. · Describe what you have already tried and where you are stuck.
- **Helpful to mention:** Which subject or topic do you need help with? · What year level are you in and what is your goal for this consultation? · What have you tried so far, and where are you getting stuck?
- **Suggested wording:** "I would like to book a consultation, but I have not yet specified what I need help with. Please let me know what details to include so I can complete my booking."
- **Official sources:** none matched — the panel shows "No matching official sources for this brief yet." Submitting the booking is still allowed; the checklist is advice, not a gate.

#### 4. VCE English text response brief (fallback mode)

**Brief**

> VCE English text response essay on my set text — can you help me check my introduction and thesis before my SAC?

**Panel output** (captured when the free model was temporarily unavailable; this is also what every brief shows when `OPENROUTER_API_KEY` is unset)

- **Notice:** "AI suggestions aren't available right now. Use the checklist and official sources below to strengthen your brief."
- **Checklist:** Done — subject, specific topic, session goal. To add — what you've tried or where you're stuck.
- **Official sources:** `[1]` VCE English and EAL (VCAA, reviewed 19 Dec 2026). The relevance floor drops unrelated subjects that only matched generic words such as "SAC" or "check".
- **Hidden in fallback:** **What we understood**, **Suggestions**, **Helpful to mention** and **Suggested wording**. The checklist, official sources, thumbs feedback row and "AI suggestions can be wrong…" disclaimer still render.

---

## API reference

All consultation and assistant endpoints require a valid Supabase session cookie (verified JWT claims). Every response carries `Cache-Control: private, no-store, max-age=0` and `Vary: Cookie`, and Row Level Security scopes the rows.

State-changing requests (`POST`, `PATCH`) additionally require:

- `Content-Type: application/json` (else `415 unsupported_media_type`).
- A request body of at most 16 KB, checked from `Content-Length` and while streaming so chunked bodies are capped too (else `413 payload_too_large`).
- A same-origin `Origin` header whenever one is present; requests without an `Origin` header (curl, server-to-server) are allowed because session cookies are `SameSite=Lax` (else `403 forbidden`).
- Per-user rate limit through the `consume_rate_limit` RPC: 30 creates, 120 updates, 20 assistant brief checks and 60 assistant feedback clicks per hourly fixed window; exceeding it returns `429 rate_limited` with `Retry-After: 300`.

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
| `POST /api/consultations` | Any signed-in user | `{ firstName, lastName, reason, localStart, timeZone }` (plus optional `Idempotency-Key` header ≤ 200 chars) | Resolves wall-clock `localStart` (`YYYY-MM-DDTHH:mm`) in the IANA `timeZone` to UTC, enforces the scheduling policy (notice, horizon, opening hours, duration, overlap) in the API and database trigger, and creates a booking for the session user. `studentId` is derived from the session. Replaying an `Idempotency-Key` returns the original booking with `200`; a malformed/unrecognised legacy `scheduledAt` field is rejected. Rate limit: 30 per hour. | `200` (idempotent replay), `201`, `400`, `401`, `403`, `409` (overlap), `413`, `415`, `422`, `429`, `500` |
| `PATCH /api/consultations/:id` | Owner student | `{ localStart, timeZone }` or `{ status }` — exactly one | Reschedules (reopens as `scheduled`, applies the same scheduling policy) or changes status to `completed`, `scheduled` or `cancelled`. Only the student who owns an active (non-cancelled) row can write; cancelled is terminal. Rate limit: 120 per hour. | `200`, `400`, `401`, `403` (cross-origin, or admin on another student's row), `404`, `409`, `413`, `415`, `422`, `429`, `500` |
| `GET /api/consultations/:id/ics` | Any signed-in user (RLS scoped) | — | Downloads an RFC 5545 iCalendar file (`text/calendar`, attachment) with UTC `DTSTART`/`DTEND` derived from `scheduled_at` + `duration_minutes`; missing/hidden rows return `404`. | `200`, `401`, `404`, `500` |
| `POST /api/assistant/brief` | Any signed-in user | `{ brief }` (3–1000 chars, strict) | Runs the pre-booking brief assistant. `context` (server-selected citations + deterministic checklist), optional `delta` events and a final `result` stream as newline-delimited JSON (`application/x-ndjson`). `result.mode` is `"ai"` when the model returned valid structured output, otherwise `"fallback"` (checklist + sources only). The model never supplies URLs; citations are resolved server-side from the curated knowledge base and filtered by an official-host allowlist. Rate limit: 20 per hour. | `200`, `400`, `401`, `403`, `413`, `415`, `422`, `429`, `500` |
| `POST /api/assistant/feedback` | Any signed-in user | `{ rating: "up" \| "down", mode: "ai" \| "fallback", citationSlugs?: string[] }` (strict) | Records a thumbs up/down for the caller only (RLS). Stores the rating, mode and cited doc slugs — never the student's brief. Rate limit: 60 per hour. | `201`, `400`, `401`, `403`, `413`, `415`, `422`, `429`, `500` |

`POST /api/assistant/brief` streaming example (one JSON object per line):

```json
{"type":"context","citations":[{"number":1,"slug":"vce-mathematical-methods","title":"VCE Mathematical Methods","url":"https://www.vcaa.vic.edu.au/…","source":"VCAA","topic":"VCE Mathematics","lastReviewedAt":"2026-12-19"}],"checklist":[…]}
{"type":"delta","text":"You need help with "}
{"type":"result","result":{"mode":"ai","summary":"You need help with chain rule questions before your SAC [1].","suggestions":[…],"clarifyingQuestions":[…],"draftReason":"I need help with chain rule questions in Maths Methods 1/2 before my SAC.","checklist":[…],"citations":[…]}}
```

The stream always ends with a `result` event. Unknown `[n]` markers in generated text are rendered as plain text, and links inside the summary are created only from the `citations` array (same tab, via the shared `ExternalLink` component).

Examples:

```bash
# List the signed-in caller's visible consultations (use your own cookie in a real request)
curl http://localhost:3000/api/consultations

# Create a consultation (authenticated browser/API client)
curl -X POST http://localhost:3000/api/consultations \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: booking-attempt-001" \
  -d '{"firstName":"Mia","lastName":"Chen","reason":"Maths Methods 1/2 — calculus.","localStart":"2027-02-10T16:30","timeZone":"Australia/Melbourne"}'

# Mark complete / incomplete / cancelled
curl -X PATCH http://localhost:3000/api/consultations/<id> \
  -H "Content-Type: application/json" -d '{"status":"completed"}'

# Reschedule (wall-clock time in the booking timezone)
curl -X PATCH http://localhost:3000/api/consultations/<id> \
  -H "Content-Type: application/json" -d '{"localStart":"2027-02-12T17:00","timeZone":"Australia/Melbourne"}'

# Download an iCalendar file
curl -OJ http://localhost:3000/api/consultations/<id>/ics
```

The browser app calls these endpoints with the session cookies automatically. There is intentionally **no `DELETE` endpoint**; cancelling is a status change that preserves history.

**Why `GET /api/consultations` returns everything for admins (page by page):** it reflects what RLS allows the caller to read. Pages that need a narrower scope add explicit filters or dedicated RPCs — the student dashboard uses `list_student_consultations()` (filtered to `auth.uid()` even for admins) and the booking-form prefill filters by the signed-in user's `student_id`, while `/admin` reads the full admin-visible set one page at a time.

---

## Database, migrations and roles

- Migrations:
  - [`supabase/migrations/20261218000000_init_mini_lms.sql`](supabase/migrations/20261218000000_init_mini_lms.sql) — enums, tables, constraints, indexes, triggers, functions, grants and RLS policies.
  - [`supabase/migrations/20261218000100_pagination_counts_rules.sql`](supabase/migrations/20261218000100_pagination_counts_rules.sql) — `consultation_status_counts()`, `list_student_consultations()`, the original future-time trigger (superseded/extended by `enforce_consultation_policy()` in the scheduling contract migration), the `rate_limit_windows` table with `consume_rate_limit()`, and the `(student_id, created_at desc)` prefill index.
  - [`supabase/migrations/20261218000200_student_dashboard_counts.sql`](supabase/migrations/20261218000200_student_dashboard_counts.sql) — `student_consultation_status_counts()`, the own-rows-only count aggregate for the student dashboard.
  - [`supabase/migrations/20261219000000_scheduling_contract.sql`](supabase/migrations/20261219000000_scheduling_contract.sql) — `scheduling_settings` (single row, read via `get_scheduling_settings()`), `consultations.time_zone` + `duration_minutes`, `enforce_consultation_policy()` trigger (opening hours, notice, horizon, timezone, duration and per-student overlap `23P01`), and `booking_idempotency_keys` with `get_idempotent_booking()` / `remember_booking_idempotency_key()`.
  - [`supabase/migrations/20261219000100_assistant_knowledge_base.sql`](supabase/migrations/20261219000100_assistant_knowledge_base.sql) — `knowledge_docs` and `knowledge_chunks` tables, the generated `tsv` full-text index, the read-only RLS policies, the `search_knowledge_chunks(p_query, p_limit)` retrieval RPC and 22 curated official documents (40 summary chunks) from VCAA, UCAT ANZ, VTAC, ACARA and university study-support services.
  - [`supabase/migrations/20261219000200_assistant_rate_limit.sql`](supabase/migrations/20261219000200_assistant_rate_limit.sql) — extends `consume_rate_limit()` with `assistant_brief` (20 per hourly window) and `assistant_feedback` (60 per hourly window).
  - [`supabase/migrations/20261219000300_assistant_feedback.sql`](supabase/migrations/20261219000300_assistant_feedback.sql) — `assistant_feedback` table with own-row `SELECT`/`INSERT` RLS policies, column-level insert grants and no update/delete privileges.
- Local seed: [`supabase/seed.sql`](supabase/seed.sql)
- Local Supabase config: [`supabase/config.jsonc`](supabase/config.jsonc) (generated by Supabase CLI v3.6; the CLI is pinned in `package.json`). `minimum_password_length` is 8, matching the sign-up validation.
- TypeScript database types: [`lib/supabase/database.types.ts`](lib/supabase/database.types.ts) is the CLI-generated output for the schema above, checked in so the app type-checks and builds before a local stack exists. After changing the schema, run `pnpm db:types` against a running local stack to regenerate it.

### Schema at a glance

| Table | Columns | Notes |
| --- | --- | --- |
| `profiles` | `id` (PK → `auth.users.id`), `role` (`student` \| `admin`), `created_at`, `updated_at` | One row per Auth user. Created by trigger; role defaults to `student`. |
| `consultations` | `id` (PK), `student_id` (→ `profiles.id`), `first_name`, `last_name`, `reason`, `scheduled_at timestamptz`, `time_zone` (IANA), `duration_minutes`, `status` (`scheduled` \| `completed` \| `cancelled`), `created_at`, `updated_at` | Non-empty/length checks, update trigger, indexes on `(student_id, scheduled_at)`, `(scheduled_at)` and `(student_id, created_at desc)`. `enforce_consultation_policy` enforces policy on insert / schedule-affecting updates. |
| `scheduling_settings` | `id` (single true row), `time_zone`, `open_time`, `close_time`, `open_weekdays`, `min_notice_minutes`, `max_horizon_days`, `default_duration_minutes`, `min_duration_minutes`, `max_duration_minutes`, `slot_step_minutes` | Single-row organisation policy. RLS enabled, no client grants; read only through `get_scheduling_settings()`; changed by trusted SQL. |
| `booking_idempotency_keys` | `user_id`, `key`, `consultation_id`, `created_at`; PK `(user_id, key)` | Internal replay protection for `POST /api/consultations`; RLS enabled, no direct client grants; access via bounded security-definer RPCs. |
| `rate_limit_windows` | `user_id` (→ `auth.users.id`), `action`, `window_start`, `hits`; PK `(user_id, action, window_start)` | Internal fixed-window API counters. RLS enabled, no policies and no client grants: only `consume_rate_limit()` (security definer) reads/writes it. |
| `knowledge_docs` | `id` (PK), `slug` (unique), `title`, `url` (unique, https), `source`, `topic`, `keywords text[]`, `last_reviewed`, `created_at`, `updated_at` | Curated official assistant sources. Read-only `SELECT` for `authenticated`; managed by migrations. Seed content is application data, not local demo data. |
| `knowledge_chunks` | `id` (PK), `doc_id` (→ `knowledge_docs.id`), `chunk_index`, `content`, generated `tsv tsvector` | Read-only summary chunks with a GIN full-text index. Reached through `search_knowledge_chunks()` (security invoker, so RLS still applies). |
| `assistant_feedback` | `id` (PK), `user_id` (→ `auth.users.id`), `rating` (`1` \| `-1`), `mode` (`ai` \| `fallback`), `citation_slugs text[]`, `created_at` | Thumbs up/down on brief checks. Own-row `SELECT`/`INSERT` RLS; no update/delete grants; never stores brief text. |

### Functions and RPCs

| Function | Security | Purpose |
| --- | --- | --- |
| `handle_new_user()` | definer, `search_path = ''` | Auth trigger: creates a `student` profile for every new user, ignoring metadata. |
| `is_admin()` | definer, `search_path = ''` | Boolean used by the admin SELECT policy. Executable only by `authenticated`. |
| `enforce_consultation_policy()` | definer, `search_path = ''` | BEFORE INSERT / UPDATE OF `scheduled_at, time_zone, duration_minutes` trigger: validates IANA zone and duration; for authenticated writes enforces future, minimum notice, horizon, open weekdays/hours and per-student overlap (`23P01`). Trusted owner/service writes without `auth.uid()` skip user-policy checks; status-only toggles do not fire it. |
| `get_scheduling_settings()` | definer, `search_path = ''` | Returns the single `scheduling_settings` row to `authenticated`; direct table access is denied. |
| `get_idempotent_booking(p_key)` / `remember_booking_idempotency_key(p_key, p_consultation_id)` | definer, `search_path = ''` | Caller-scoped lookup and storage of booking idempotency keys; only `authenticated`, own bookings only. |
| `consultation_status_counts()` | invoker (RLS applies), `search_path = ''` | One aggregate scan returning `total, scheduled, completed, cancelled` for every row the caller can see under RLS (own rows for students, all rows for admins). Used by the admin register summary cards. |
| `student_consultation_status_counts()` | invoker, `search_path = ''` | Same four counts filtered to `student_id = auth.uid()`. Used by the student dashboard summary cards for every role, so an admin visiting their personal dashboard sees totals for their own bookings only — matching the `list_student_consultations()` list next to them. |
| `list_student_consultations(p_limit, p_offset)` | invoker (RLS applies), `search_path = ''` | Paged student dashboard query: filters `student_id = auth.uid()` (even for admins), orders scheduled rows soonest-first then history most-recent-first, clamps limit to 1–100 and offset to ≥ 0. |
| `consume_rate_limit(p_action)` | definer, `search_path = ''` | Atomically increments the caller's hourly window counter for `consultation_create` (30), `consultation_update` (120), `assistant_brief` (20) or `assistant_feedback` (60), prunes old windows for that user and returns whether the request is within quota. Unknown actions return `false`. Executable only by `authenticated`. |
| `search_knowledge_chunks(p_query, p_limit)` | invoker (RLS applies), `search_path = ''` | Stems the student's brief with the English text-search configuration, matches `knowledge_chunks.tsv` with an OR of the query lexemes, and ranks chunks by `ts_rank_cd` plus a boost when a lexeme appears in the document title or keywords. Returns at most 20 ranked chunks (clamped 1–20, default 8). Executable only by `authenticated`. |

### Security in brief

- **RLS is the authority.** Students select/insert/update only their own consultations; inserts must be their own and `scheduled`; updates are blocked once a row is `cancelled`. Admins get a `SELECT` policy across all consultations and **no admin write policy**. There is no delete privilege or delete policy.
- **Least-privilege grants.** Authenticated clients may read profiles (RLS narrows to their own), select consultations, insert only `student_id, first_name, last_name, reason, scheduled_at, time_zone, duration_minutes`, and update only `scheduled_at, status, time_zone, duration_minutes`. Names, reason, owner, timestamps and role cannot be forged. `rate_limit_windows`, `scheduling_settings` and `booking_idempotency_keys` have no direct client grants.
- **Trigger-enforced student role.** `handle_new_user` is `security definer`, has a fixed empty `search_path`, and inserts `role = 'student'` regardless of metadata. It backfills profiles for pre-existing Auth users too.
- **Scheduling policy in the database.** The API resolves `localStart` + `timeZone` to UTC and returns field errors, and the `consultations_enforce_policy` trigger independently enforces future/notice/horizon/open-hours/duration rules with `23514` and per-student overlap with `23P01` for authenticated writes, so a direct PostgREST call cannot bypass them. Trusted owner/service seed writes without `auth.uid()` skip user-policy checks. The API maps trigger violations to `scheduledAt` field errors (or `409 conflict` for overlap).
- **Paging and counts in SQL.** Dashboard/admin rows are paged with `range()`/RPC `limit`/`offset` (with a PostgREST `416` past-the-end fallback on the API), and summary counts come from SQL aggregates — `student_consultation_status_counts()` for the own-rows dashboard and `consultation_status_counts()` for the RLS-scoped admin register; nothing relies on PostgREST's default 1,000-row cap or on counting one fetched page.
- **Rate limiting in the database.** `consume_rate_limit()` keeps atomic per-user fixed-window counters that work across server instances; the API fails open (logging the error) if the RPC is unavailable, since RLS and constraints still guard writes.
- **Admin helper.** `is_admin()` is a read-only `security definer` boolean function with `search_path = ''`; execute is granted only to `authenticated`.
- **Assistant knowledge base is read-only and grounded.** `knowledge_docs`/`knowledge_chunks` have `SELECT`-only grants and policies for `authenticated`; nobody can write them through the API. The model receives numbered excerpts and may only cite `[n]` numbers; the route resolves those numbers to the stored URLs after checking an HTTPS official-host allowlist (`vcaa.vic.edu.au`, `ucat.edu.au`, `vtac.edu.au`, `australiancurriculum.edu.au`, `unimelb.edu.au`, `monash.edu`, `deakin.edu.au`). Any model-supplied URLs or Markdown links are stripped from generated text, and the UI never auto-links model text — only citation entries render as links.
- **Assistant feedback is own-row only.** `assistant_feedback` grants `SELECT` plus column-level `INSERT (user_id, rating, mode, citation_slugs)` to `authenticated`; RLS policies restrict both to `auth.uid()`. There is no `UPDATE` or `DELETE` grant, and no brief text is stored.
- **Assistant model key stays on the server.** `OPENROUTER_API_KEY` is read only in `lib/assistant/openrouter.ts` (`server-only`). Browser code calls `/api/assistant/brief`, never OpenRouter, so the production CSP `connect-src 'self'` is unchanged. Missing keys, provider errors, timeouts and invalid model output all fall back to the deterministic checklist and official sources; model output is logged only as a safe error kind/status, never with the brief or raw response.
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

`pnpm test:integration` reads the local API URL and publishable key from `supabase status -o json` and refuses to run against non-local URLs. It signs in with the seeded demo accounts, exercises RLS, grants, the scheduling-policy/overlap triggers, settings/idempotency RPCs and rate limits through real PostgREST, and writes some local demo data (a cancelled booking and rate-limit hits) — run `pnpm db:reset` afterwards for a clean slate.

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
   - `OPENROUTER_API_KEY=<server-only OpenRouter key>` (optional — enables AI suggestions for the pre-booking assistant; never expose it as `NEXT_PUBLIC_*`. Optionally set `OPENROUTER_MODEL` and `OPENROUTER_BASE_URL`.)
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
| `pnpm test` | Run the Vitest unit/component suite (opt-in integration and E2E suites are excluded). |
| `pnpm test:watch` | Run Vitest in watch mode while developing. |
| `pnpm test:integration` | Run the opt-in PostgREST/Auth integration suite against the running local Supabase stack (refuses non-local URLs). |
| `node scripts/smoke-assistant.mjs` | Manual Playwright smoke test of the brief assistant against local Supabase (`pnpm dev` must not already be running). Runs in fallback mode without `OPENROUTER_API_KEY`, or AI mode when the key is set (`EXPECT_AI=0`/`1` overrides); writes a screenshot to the temp directory. |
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
- **No service-role key in runtime.** The publishable key and user cookies are sufficient for Supabase access; there is no privileged bypass path in the app. The only other server secret is the optional `OPENROUTER_API_KEY` used solely by the pre-booking assistant adapter (`server-only`); it never reaches the browser and is never logged.

### Pre-booking assistant decisions

- **Curated retrieval first, no vector database.** `knowledge_docs` / `knowledge_chunks` hold 22 hand-picked official pages (VCAA study designs, UCAT ANZ, VTAC, ACARA and university study skills) as short original summaries. Retrieval is Postgres full-text search (`tsvector` + GIN) with OR-combined stemmed lexemes, a title/keyword boost and a relative relevance floor in `lib/assistant/sources.ts` (rows below `max(0.5, 0.55 × topRank)` are dropped so cross-subject matches on generic words do not become sources). This adds no extension, embedding provider or external search service and keeps the whole stack in Supabase. Embeddings/hybrid search are a later upgrade if paraphrased questions start missing.
- **Server-side OpenRouter streaming, provider-agnostic adapter.** `lib/assistant/openrouter.ts` calls the OpenRouter chat-completions API (`nvidia/nemotron-3.5-super-vl:free` by default, `OPENROUTER_MODEL` / `OPENROUTER_BASE_URL` overridable) with `stream: true`, `reasoning: { enabled: false }` (the hybrid model otherwise spends the whole output budget on hidden reasoning and returns no content) and a strict JSON schema (`summary`, `suggestions`, `clarifyingQuestions`, `draftReason`). If the upstream rejects `response_format` or the reasoning flag with a 400, the adapter retries without that parameter (at most three attempts). No browser SDK or provider key ships to the client, so CSP `connect-src 'self'` still holds. The route streams newline-delimited JSON (`context` → `delta` → `result`) so official sources and the deterministic checklist appear immediately and the summary types out; only the `summary` string is extracted from the partial JSON.
- **Links are grounded by construction.** The model sees numbered excerpts and may only emit `[n]` numbers. The server picks at most four sources / six chunks, numbers them in retrieval order, resolves URLs from the database, checks them against an HTTPS official-host allowlist and drops any source the model did not receive. Markdown links and bare URLs in generated text are stripped in `parseModelFeedback`; the UI renders inline `[n]` markers as links only when they match a server citation and never turns other text into links. Output that fails Zod/JSON validation becomes a `fallback` result instead of an error.
- **Deterministic checklist and graceful degradation.** `buildChecklist()` always checks four things (subject, specific topic/task, session goal, what was tried/stuck) without the model. Without `OPENROUTER_API_KEY`, on provider error/timeout (25 s), on invalid output or when the knowledge RPC fails, the endpoint still returns `context` + `fallback` result with the checklist and whatever official sources matched; booking is never blocked. Retrieval failure is logged and answers with no citations.
- **Prompt-injection and privacy boundaries.** The student's brief is wrapped in `<student_brief>` tags (any closing tag is neutralised) and the system prompt treats it as untrusted data. The model has no tools and no database access. Briefs are not logged or stored; feedback rows store only rating, mode and cited doc slugs under own-row RLS. The panel includes a one-line notice that AI suggestions can be wrong and links to official sources.
- **Cost and abuse controls.** `assistant_brief` (20/hour) and `assistant_feedback` (60/hour) extend `consume_rate_limit()`; requests keep the existing Origin, JSON content-type, 16 KB body cap, strict Zod schema and no-store checks. Input is capped at 1000 characters (matching the reason field), output at 1200 tokens, with a 25-second provider deadline and stream cancellation via `AbortController` when the client disconnects.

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
- **Scheduling policy:** `scheduling_settings` is the single source of truth (defaults: `Australia/Melbourne`, Mon–Sat 08:00–20:00, 60-minute minimum notice, 180-day horizon, 60-minute default duration, 30–120 minute bounds, 15-minute slot step). New bookings and reschedules must be future, inside notice/horizon/hours, within duration bounds and non-overlapping with the same student's active scheduled bookings. The API and client validate for immediate field feedback **and** the database `enforce_consultation_policy()` trigger enforces the same rules for authenticated writes (`23514`, overlap `23P01`). Trusted owner/service writes such as `seed.sql`, pgTAP fixtures and reschedule/status-only legacy rows have no `auth.uid()` or do not fire the schedule trigger; status-only complete/incomplete toggles on past rows remain allowed.
- **Timezone:** stored as `scheduled_at timestamptz` (UTC instant) plus `time_zone` (IANA) and `duration_minutes`. Clients send wall-clock `localStart` + `timeZone`; the API resolves with an `Intl` offset-sampling algorithm that rejects nonexistent spring-forward times and deterministically resolves repeated fall-back times to the earlier occurrence (platform/Node independent). Displays always use the stored booking timezone with deterministic Australian English locale on server and client (`LocalDateTime`/`LocalDateBadge`) — no UTC fallback flash, no hydration swap, and no dependence on the viewer's device timezone. Admins see the same wall-clock time as the student.
- **Names are per consultation**, as requested by the booking form. The form prefills first/last name from the student's latest booking, but there is no separate profile-editing feature.
- **Admin accounts can use the student dashboard/book for themselves** (the sidebar shows both areas for admins), but their dashboard only lists their own bookings because the page filters by `student_id`. The admin register remains read-only for other students' bookings.

### Scope limits and assumptions

- **Offset pagination, no search/filtering** on the lists. The dashboard and admin register page 20 rows at a time (`?page=`), and `GET /api/consultations` accepts `limit` (1–100, default 50) and `offset` (max 100,000), so nothing silently truncates at PostgREST's 1,000-row cap. Offset paging is simple and sufficient here; very deep offsets on large tables would favour keyset pagination, and admin filters/search are natural next steps.
- **Rate limits are per-user fixed hourly windows** (30 creates, 120 updates, 20 assistant brief checks, 60 assistant feedback clicks). That protects the write and model-backed APIs from runaway scripts/abuse; auth endpoints still rely on Supabase Auth's built-in rate limits and no CAPTCHA is configured. Rate-limit windows are pruned opportunistically for the calling user.
- **The assistant is coaching, not official advice.** It only knows the 22 curated official docs and general study-brief guidance; it does not verify the student's facts, check timetable clashes with school assessment dates, or answer policy questions outside the knowledge base. With no API key or when the free OpenRouter model is rate-limited/unavailable, the panel shows checklist + official sources only. Only the summary is streamed; suggestions, questions and the draft arrive with the final result. No conversation history is kept, and feedback is the only stored interaction signal.
- **No tutor-specific availability, notifications or email reminders.** The scheduling policy enforces studio opening hours, notice, horizon, duration and self-overlap; there is no tutor resource/calendar or slot inventory, and no confirmation/reminder email delivery (calendar export is available via `/api/consultations/:id/ics`). See [`docs/roadmap.md`](docs/roadmap.md).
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
pnpm test        # Vitest: 39 files passed, 459 passing tests (6 opt-in integration cases skipped)
pnpm build       # Next.js production build

# Requires the local Supabase stack to be running:
pnpm db:test          # pgTAP: 125 assertions across two files for roles, triggers, grants, RLS, scheduling policy, RPCs, assistant retrieval and rate limits
pnpm test:integration # opt-in Vitest checks through real local PostgREST/Auth (6 tests)
pnpm test:e2e         # Playwright Chromium E2E: 6 tests across desktop-1440 and mobile-390 (run `pnpm db:reset` first)
```

**Vitest — 459 passing tests across 39 files (plus the skipped opt-in integration file)**

- **Validation, pagination and redirect safety:** trimming, limits at and one over the boundaries, missing/non-string fields, wall-clock `localStart` + IANA `timeZone` validation (rejects offsets/legacy `scheduledAt`/invalid calendar values), strict rejection of unknown or client-owned fields, single-shape PATCH payloads, UUID params, pagination query bounds and defaults, `page` param parsing/clamping and offset maths, `zodFieldErrors` grouping, locale/timezone formatting including day-boundary cases and invalid input, and `safeNextPath` (tab/newline/NUL control-character bypass attempts, dot-segment normalisation into `//host`, percent-encoded separators, same-origin dot-segment normalisation).
- **Scheduling/timezone helpers (`lib/scheduling/*.test.ts`):** valid IANA zone checks, `YYYY-MM-DDTHH:mm` calendar validity (30 February, hour 24, minute 60), Melbourne/New York DST offsets across the year, nonexistent spring-forward rejection, deterministic repeated fall-back resolution, instant→local round-trips, zoned weekday/parts and zone abbreviations; default policy normalisation, future/exact-now boundary, minimum notice boundary, horizon, closed weekdays, opening hours including overruns past close, duration bounds, database violation mapping for `23514`/`23P01`; slot generation excluding notice/closed/horizon/DST-gap slots, selectable-day logic, time label/weekday formatting.
- **HTTP helpers and rate limiting:** `readJsonBody` content-type validation (charset allowed, text/plain/form/multipart rejected), malformed and empty JSON, multi-byte UTF-8 split across stream chunks, size failures via `Content-Length` and via a chunked stream without `Content-Length`, exact limit boundary, status/code mapping (`415`/`413`/`400`), JSON envelopes with pagination and extra headers (`Retry-After`), `isAllowedOrigin` (same-origin, cross-origin, malformed/null/non-http Origin, https downgrade, port mismatch, host casing/default-port normalisation, reverse-proxy headers), and `enforceRateLimit` (allow, 429 + `Retry-After`, fail-open with logging).
- **Route Handlers (`app/api/consultations/**`):** unauthenticated short-circuiting, malformed JSON (`400`), schema and business validation (`422`), wall-clock resolution including nonexistent DST times, minimum notice boundary, policy violations, pagination (`limit`/`offset` bounds, slicing, exact total and `hasMore`, invalid query → `422`, empty `limit`/`offset` treated as defaults, PostgREST `416` past-the-end fallback with count-only query and its failure path), unsupported media type (`415`) and oversized bodies (`413`), cross-origin rejection (`403`) and same-origin allowance, rate-limit quota consumption and `429`, check-constraint mapping (`23514` → `422`, policy messages → `scheduledAt`/`localStart` field errors), overlap `23P01` → `409 conflict`, idempotent replay (`200`) and overlong key (`400`), database failures (`500` with generic messages and server logging), successful `GET`/`POST`/`PATCH` response envelopes and no-store/Vary headers, session-derived ownership, lookup/filter scoping, admin `403` on another student's row, missing rows and malformed IDs (`404`), terminal cancellation (`409`), conditional-update race (`409`), and the full complete → incomplete → cancel → conflict lifecycle plus reschedule reopening as `scheduled`; plus iCalendar export route tests (auth/malformed/404/headers/body/500).
- **UI component tests (jsdom + Testing Library + jest-dom + axe-core):** `FormField` label/hint/error id wiring; `DateTimePicker` trigger aria/placeholder/value display in booking timezone, calendar open, disabled Sunday, selectable day + time-slot group commit (`localStart`), today notice filtering, Escape close/focus return, Clear, axe zero-violation check and `validatePickerValue` policy/DST messages; `LocalDateTime`/`LocalDateBadge` deterministic booking-zone rendering (AEST/AEDT, New York offset, no UTC fallback); `BookingForm` client validation/focus, idempotency header payload/redirect, server overlap field-error mapping and network-failure retry key reuse; iCalendar text escaping/folding/UTC start-end/status/filename tests.
- **Auth actions and guards:** invalid/missing fields, email normalisation, sign-in/sign-up error mapping (bad credentials, unconfirmed email, existing account, weak password, rate limits, disabled sign-ups, network failure, unknown errors, plus email-field errors for invalid/unauthorized addresses and distinct email-quota messaging), PKCE redirect origin resolution (`NEXT_PUBLIC_SITE_URL` preferred, request `Origin`, localhost fallback), immediate-session vs check-email sign-up outcomes, sign-out local-scope fallback, `getClaims()` session parsing, profile loading/errors, `requireProfile`/`requireAdmin` redirects, and the API guard's 401/500 responses. Auth/booking/reschedule forms now share `FormField` (`components/ui/form-field.tsx`).
- **Session plumbing and helpers:** server client cookie adapter and `HttpOnly`/`Secure` `cookieOptions` (`getAll`/`setAll`, swallowed write failures in Server Components, missing env errors), proxy refresh propagation (refreshed cookies to response and downstream request, repeated `setAll`, `HttpOnly`/`Secure` cookies, cache headers, missing env error), `/auth/callback` code exchange, error redirects, control-character and unsafe `next` rejection, configured site origin, and the fetch wrapper's request shape, encoded URLs, error envelopes, malformed/non-JSON/primitive payloads and network failures.
- **Pre-booking assistant (`lib/assistant/*.test.ts`, `app/api/assistant/**/route.test.ts`, `components/consultations/brief-assistant.test.tsx`):** brief/feedback schema validation (trim, length bounds, strict unknown-field rejection, slug validation); deterministic checklist heuristics on strong, vague, empty and subject-specific briefs; citation grouping (1-based numbering in rank order, caps of 4 sources / 2 chunks per doc / 6 context chunks, duplicate removal, relative relevance floor) and the HTTPS official-host allowlist (including lookalike and HTTP rejections); incremental summary extraction across arbitrary chunk boundaries, JSON escapes, unicode escapes, fenced JSON, and malformed escapes; model-output parsing and cleanup (code fences, braces inside strings, Markdown links and bare URLs removed, list caps, word-safe draft truncation to 1000 chars, invalid output → `null`); prompt construction and `</student_brief>` neutralisation; OpenRouter adapter (default model, env overrides, request shape and strict JSON schema, SSE parsing with lines and multibyte UTF-8 split across chunks, `[DONE]`, non-streamed JSON fallback, sequential retry without `response_format` and the reasoning flag, error mapping, abort/network/empty handling); browser NDJSON client (split lines, context/delta/result callbacks, error envelopes, dropped connection, missing result, feedback POST); `/api/assistant/brief` guards (401/403/429/415/413/400/422, `assistant_brief` quota action, retrieval args), event order, end-to-end AI result, fallback when unconfigured/provider error/invalid output, partial summary deltas followed by fallback, client-disconnect abort, resilience when search fails, and citation URL filtering; `/api/assistant/feedback` guards, strict schema, session-derived owner, up→1 / down→−1 mapping, response envelopes and insert-failure handling; `BriefAssistant` component (short-brief message, pending state, streamed summary deltas before the final result, streamed result with inline citation links, sources, checklist, apply draft callback, thumbs feedback and feedback failure, fallback copy, rate-limit error and retry, unauthenticated redirect, stale notice and re-check).
- **Integration (`tests/integration/postgrest.integration.test.ts`, opt-in via `pnpm test:integration`):** 6 real local Gotrue/PostgREST checks for seeded Mia/Leo/Admin: RLS read scoping, counts/list parity, ordering and pagination (including admin own-dashboard scoping), real insert/update with column grants, forged owner, overlap `23P01` and scheduling-policy `23514` triggers, terminal cancellation, admin read-only, rate-limit RPC quotas/anonymous denial, RPC-only `get_scheduling_settings()` and direct-table denial for settings/idempotency keys.

**pgTAP — 125 assertions across two files**

Run with `pnpm db:test` once the local stack is up; verified in this revision against the local stack (125/125 pass after `pnpm db:reset`). `supabase/tests/consultations_rls.test.sql` (93 assertions) runs in a rolled-back transaction with isolated fixture users and checks: trigger-created student profiles (even with admin metadata), function execute privileges (all RPCs including `get_scheduling_settings()`, idempotency RPCs and denial of `enforce_consultation_policy`), own-row isolation for two students, profile self-only reads, column update/insert restrictions (names, owner, ids, status), booking defaults, complete/incomplete/reschedule/cancel transitions, terminal cancellation, no deletes, blocked self-promotion, admin read-all and read-only behaviour, anonymous denial, `consultation_status_counts()` and `student_consultation_status_counts()` (own-rows for students and admins), `list_student_consultations()` ordering/pagination/clamping/scoping, the scheduling policy trigger (past, minimum notice, horizon, closed weekday, outside hours, invalid timezone, duration bounds, overlap `23P01`, boundary slot ending at close allowed), settings/idempotency direct-table denial and own-row idempotency RPC scope, rate-limit windows/quota buckets, plus postcondition checks that blocked writes leave data unchanged.

**Browser E2E — Playwright (6 tests, desktop-1440 + mobile-390)**

Run with `pnpm test:e2e` against the local stack (`pnpm db:reset` first; the config starts an isolated Next dev server on port 3210 with `.next-e2e` and local Supabase env, overriding `.env.local`). Covers sign-in as seeded Mia, verifying no `datetime-local` input, opening the shadcn popover/calendar, selecting a policy-valid day and time, booking, reschedule through the same picker inside the dialog, cancelling cleanup, no horizontal overflow and screenshots saved as artifacts, keyboard Escape/focus and skip-link focus, and a New York browser-timezone context proving dashboard times still render in Melbourne AEST/AEDT. CI (`.github/workflows/ci.yml`) runs lint/typecheck/unit/build and a second job with local Supabase pgTAP, integration and Playwright, uploading artifacts on failure. On pushes to `main` (or manual `workflow_dispatch`), after both test jobs pass, it applies pending Supabase production migrations (`supabase db push --remote --dry-run` then `--remote`), then builds and deploys the prebuilt Vercel production artifact with the Vercel CLI; `vercel.json` disables Vercel's automatic `main` Git deployments so migrations always run first. See [`docs/cicd.md`](docs/cicd.md) for the pipeline, secrets, rotation and migration-safety notes; `renovate.json` configures dependency updates.

`supabase/tests/assistant.test.sql` (32 assertions) checks the curated catalogue (22 docs, HTTPS-only URLs), read-only knowledge privileges for `authenticated` and denial for `anon`, `search_knowledge_chunks()` execute grants and retrieval results for methods/UCAT/empty/limit queries, the 20-per-hour `assistant_brief` and 60-per-hour `assistant_feedback` quotas plus unknown-action rejection, `assistant_feedback` own-row RLS (read/insert own row, hide another user's row, reject another user's id, no update/delete), check constraints (rating, mode, no null slugs) and anonymous denial of the knowledge tables and search RPC.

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
10. On `/consultations/new`, click **Check my brief** with a short, vague brief and with a Maths Methods brief. Confirm the checklist and official sources (VCAA / UCAT ANZ links) render in fallback mode when `OPENROUTER_API_KEY` is unset. With a key set, confirm the summary streams, suggestions/clarifying questions and "Suggested wording" render, **Use this wording** fills the reason field, and the thumbs buttons return `201` from `POST /api/assistant/feedback`. Submitting the booking still works normally in every case.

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
  api/assistant/brief, feedback       Brief-check NDJSON stream + thumbs feedback Route Handlers
  auth/callback                       PKCE email-confirmation callback
  page.tsx                            Public landing page
  globals.css                         Tailwind v4 + shadcn tokens + Contour palette
next.config.ts                        Security headers (CSP/HSTS in prod), poweredByHeader off
proxy.ts                              Next 16 session-refresh entry point
lib/
  api/                                HTTP helpers (body/content-type/Origin), auth guard, rate limiter
  assistant/                          Curated-source retrieval, prompt, OpenRouter adapter, feedback parsing, checklist, browser stream client
  auth/                               Server Actions, site-origin resolution, session guards, redirect safety
  consultations/                      Types, Zod schemas, formatting, pagination helpers, fetch helper
  supabase/                           Server client, SSR cookie options, proxy session refresh, DB types
components/
  app/                                Sidebar + mobile navigation
  auth/                               Auth shell and forms
  brand/                              Official Contour logo components (lockup + mark)
  consultations/                      Consultation card, booking form, brief assistant, date picker, pagination nav, status/date helpers
  ui/                                 shadcn/ui components
supabase/
  config.jsonc                        Local Supabase settings (Auth URLs, seed path, password length)
  migrations/20261218000000_init_mini_lms.sql
  migrations/20261218000100_pagination_counts_rules.sql
  migrations/20261218000200_student_dashboard_counts.sql
  migrations/20261219000100_assistant_knowledge_base.sql
  migrations/20261219000200_assistant_rate_limit.sql
  migrations/20261219000300_assistant_feedback.sql
  seed.sql                            Local demo users + sample consultations
  tests/consultations_rls.test.sql    pgTAP role, grant, RLS, RPC and trigger tests
  tests/assistant.test.sql            pgTAP knowledge-base, retrieval, assistant rate-limit and feedback RLS tests (32 assertions)
scripts/test-integration.mjs          Local-only runner for the opt-in PostgREST integration tests
scripts/smoke-assistant.mjs           Manual Playwright smoke test for the brief assistant (fallback or AI mode)
tests/helpers/                        Shared Vitest fixtures and in-memory query double
tests/integration/                    Opt-in local Supabase integration suite
docs/architecture.md                  Architecture, data model, RLS matrix, API contract, ADRs
DESIGN.md                             Design system: tokens, components, surfaces, UX writing, accessibility
```
