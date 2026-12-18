# QA Report — Contour Learning Hub Mini-LMS

> **Addendum 2026-12-19 — scheduling/date-time remediation.** The native
> `datetime-local` fields were replaced by a composed shadcn date-time picker
> shared by booking and reschedule (ADR 0002). The scheduling contract (ADR 0001)
> now stores booking timezone + duration, reads a single `scheduling_settings`
> policy, enforces opening hours/notice/horizon/duration and per-student overlap
> in PostgreSQL (`enforce_consultation_policy`) and the API, accepts wall-clock
> `localStart` + `timeZone` (breaking v2 API), adds `Idempotency-Key` replay
> protection and `.ics` calendar export, and renders times deterministically in
> the stored booking timezone. Shared `FormField`, workspace/auth skip links,
> token cleanup, jsdom Testing Library + axe component tests, Playwright E2E
> (`pnpm test:e2e`, 6 tests across desktop/mobile and browser timezones), CI and
> Renovate configuration were added. Final verification for this revision:
> `pnpm lint`, `pnpm typecheck`, `pnpm test` (39 files passed, 459 tests, 6
> integration cases skipped by default), `pnpm build`, `pnpm db:test` (125/125),
> `pnpm test:integration` (6/6) and `pnpm test:e2e` (6/6) all pass locally; the
> GitHub Actions workflow is configured for CI but was not executed locally.
> See `docs/openapi.yaml`, ADRs and `docs/roadmap.md`; the historic report below
> describes the pre-remediation baseline and is superseded where it mentions
> datetime-local, viewer-timezone display or the UTC fallback marker.

Date: 2026-12-18
Canonical tracker: [`docs/feature-status-tracker.csv`](feature-status-tracker.csv) — **86 user stories**, all passing (79 `Pass`, 3 `Pass (fixed)`, 4 `Pass (unit)`).

## 1. Scope and method

The audit followed the four-phase loop requested:

1. **Feature inventory** — read the application source, database migration, tests and architecture docs; wrote one user story with code-derived expected behaviour for every feature in the canonical tracker (86 rows, including 15 rows added for the pagination, rate-limiting, security-hardening and database-rule features).
2. **Test run 1** — exercised every story against the running app, REST API, direct PostgREST/RLS calls and production server; recorded results and documented every error in the tracker. Lighthouse was run for accessibility/best-practices/SEO checks. Automated suites were run: Vitest, ESLint, TypeScript, production build, pgTAP and the opt-in PostgREST/Auth integration suite.
3. **Fixes** — fixed all five errors found (see section 4) with regression tests and documentation updates.
4. **Retest** — re-ran the full unit/type/build/DB/integration suites, re-tested each fixed behaviour live, and re-ran Lighthouse on all key pages (100 Accessibility, 0 failed audits on every page).

The repository was concurrently updated by another session during the audit (pagination, SQL counts, rate limits, security headers/cookies, redirect hardening, new migrations committed as `34d55da`). The full QA pass was therefore re-baselined against that settled, committed code. Both new migrations (`20261218000100_pagination_counts_rules.sql` and `20261218000200_student_dashboard_counts.sql`) were applied to the linked hosted Supabase project (`udxvndkgbaotpqucphuj`) so live testing matched the code. Hosted QA rows and rate-limit windows were removed afterwards (3 demo accounts, 0 consultations remain).

## 2. Environment

| Piece | Details |
| --- | --- |
| App | Next.js 16.5.3 dev server (`http://localhost:3000`) and production server (`next start`, `http://localhost:3100` with `NEXT_PUBLIC_SITE_URL=https://app.example.test`) |
| Database (live) | Hosted Supabase project `udxvndkgbaotpqucphuj`; all three migrations applied; demo accounts `mia.chen@example.com`, `leo.williams@example.com`, `admin@contour.example` |
| Database (local) | Docker Supabase stack (reset to clean seed by prior session); used for `pnpm db:test` and `pnpm test:integration`; Docker CLI path added for those commands |
| Browser | Chrome DevTools automation: isolated contexts per user, real form logins, API fetches with real SSR session cookies, mobile viewport 390×844, reduced-motion emulation, network offline emulation |
| Accessibility | Lighthouse via Chrome DevTools (desktop and mobile) |

## 3. Results by area

| Area | Stories | Outcome |
| --- | --- | --- |
| Landing, 404, redirects | 4 | Pass — content, anchors/CTAs, signed-in redirects, 404 verified live |
| Authentication (sign-up, sign-in, callback, sign-out) | 12 | Pass, with 2 fixed findings; live signup success path blocked by hosted Supabase email quota (covered by unit tests) |
| App shell / navigation | 5 | Pass — student/admin sidebars, mobile Sheet, brand link, loading/error boundaries |
| Dashboard lifecycle | 13 | Pass — counts, ordering, complete/incomplete, reschedule (incl. reopening completed), cancel, terminal state, 409 conflict and offline error paths |
| Booking form | 7 | Pass — prefill, validation/focus, limits, future rule, pending state, server field-error mapping, offline alert |
| Admin register | 7 | Pass — guard, empty state, all-user listing, SQL counts, read-only UI (only pagination controls), own-dashboard scoping |
| Pagination & SQL counts | 5 | Pass — dashboard/admin 20-row pages, out-of-range pages, invalid params, single-page footers, `student_consultation_status_counts()` own-row scoping |
| REST API | 14 | Pass — auth, ownership (404/403), lifecycle & terminal 409, validation, pagination metadata + 416 past-end fallback, 415/413/403 hardening, 429 rate limits with `Retry-After` |
| Database / RLS / rules | 9 | Pass — trigger student role, profile/consultation RLS, column grants, no delete, future-time trigger, rate-limit table/function, constraints |
| Security | 4 | Pass — production security headers/CSP/HSTS, `HttpOnly`+`Secure` session cookies, redirect sanitisation, `NEXT_PUBLIC_SITE_URL` |
| UX / timezone / accessibility / motion | 5 | Pass after fixes — local timezone round-trips, explicit UTC fallback marker, Lighthouse 100 across pages, mobile layouts at 390px, reduced-motion support |
| Quality | 1 | Pass — see section 5 |

## 4. Error log

### ERR-01 — Invalid email address from sign-up shown as a generic error
- **Story:** US-AUTH-05 · **Severity:** Medium (UX / recovery)
- **Symptom:** Signing up with an address Supabase rejects (`email_address_invalid`, e.g. `qa.student.<ts>@example.com`) returned the generic alert “We could not complete that request. Try again.” with no guidance about the email address.
- **Evidence:** Server log `Sign-up failed: email_address_invalid Email address "…" is invalid`; UI alert generic. Also observed while validation was added around `mapAuthError`.
- **Root cause:** `mapAuthError` did not handle Supabase email-address error codes, and `signUpAction` only returned a form-level error string rather than an email field error.
- **Fix:** `lib/auth/actions.ts` — added `emailFieldErrorFor()` mapping `email_address_invalid` / email `validation_failed` (case-insensitive message check) to “Enter a valid email address.” and `email_address_not_authorized` to a specific message, returned as an `email` field error with top alert “Check the highlighted fields.”; `mapAuthError` reuses the same helper. Added regression tests in `lib/auth/actions.test.ts` for invalid, unauthorized, case-insensitive email validation failures, non-email validation fall-back, and the rate-limit variants.
- **Retest:** Live signup with an `@example.com` address now shows the top alert and “Enter a valid email address.” under the Email field. Unit tests 32/32 in `actions.test.ts` (9 new cases; full suite 297/297).

### ERR-02 — Email-send rate limit message was misleading
- **Story:** US-AUTH-05 · **Severity:** Low (UX copy)
- **Symptom:** When Supabase returned `over_email_send_rate_limit`, the UI said “Too many attempts. Wait a minute and try again.” — but the limit is a confirmation-email send quota that does not clear in a minute.
- **Evidence:** Live hosted signup attempt returned `over_email_send_rate_limit`; alert text was “Too many attempts. Wait a minute and try again.”
- **Root cause:** `over_email_send_rate_limit` and `over_request_rate_limit` shared one message branch in `mapAuthError`.
- **Fix:** `lib/auth/actions.ts` — split the branches: `over_email_send_rate_limit` (code or “email rate limit” message) → “Too many confirmation emails requested. Wait a while and try again.”; `over_request_rate_limit` / other rate-limit messages keep “Too many attempts. Wait a minute and try again.” Updated the existing test expectation and added edge cases for message-only errors and request-rate-limit sign-ups.
- **Retest:** Live signup attempt hitting the hosted email quota now shows “Too many confirmation emails requested. Wait a while and try again.” Vitest 297/297 pass.

### ERR-03 — Colour contrast failures across landing, shell, dashboard and auth-adjacent pages
- **Story:** US-UX-02 · **Severity:** Medium (accessibility, WCAG AA)
- **Symptom:** Lighthouse Accessibility scored 96 with `color-contrast` failures:
  - landing step numbers `text-brand-muted/60` — 2.63:1 on white;
  - landing admin-preview reasons `text-brand-cream/60` — 4.13:1, preview note `text-brand-cream/55` — 4.2:1 (mobile flagged the note);
  - app sidebar section labels `text-brand-muted/75` — 3.54:1;
  - dashboard summary card notes `text-brand-muted/85` — 4.39:1;
  - app footer `text-brand-muted/80` — 3.84:1.
- **Evidence:** Lighthouse desktop/mobile audits before the fix (Accessibility 96 on landing, dashboard, admin register and booking; 5 contrast nodes on landing desktop and 7 on mobile; label-in-name nodes on landing/login).
- **Fix:** Raised contrast in `app/page.tsx` (step numbers → `text-brand-muted`; preview reasons/note → `text-brand-cream/85`), `components/app/app-nav.tsx` (section labels → `text-brand-muted`), `app/(app)/layout.tsx` (footer → `text-brand-muted`), `app/(app)/dashboard/page.tsx` (card notes → `text-brand-muted`).
- **Retest:** Lighthouse Accessibility **100** with 0 failed audits on landing (desktop and mobile), login, check-email, dashboard, admin register and booking form.

### ERR-04 — Brand logo link accessible name did not match its visible text
- **Story:** US-UX-02 · **Severity:** Medium (accessibility, WCAG 2.5.3 Label in Name)
- **Symptom:** Lighthouse `label-content-name-mismatch` on every `BrandLogo` with the visible pill (landing header/footer, login, auth shell): visible text `contour LEARNING HUB` vs `aria-label="Contour Learning Hub home"`.
- **Evidence:** Lighthouse nodes on landing (2) and login (1) before fix.
- **Root cause:** `BrandLogo` overrode its accessible name with a mixed-case `aria-label` while the pill was styled `uppercase`, so the names did not match.
- **Fix:** `components/brand/logo.tsx` — removed the overriding `aria-label`; the accessible name now comes from the visible `contour` + `Learning Hub` text plus an `sr-only` “ home”; the pill no longer applies CSS `uppercase` (renders “Learning Hub”). Hover/focus styling unchanged.
- **Retest:** Lighthouse `label-content-name-mismatch` gone; landing desktop/mobile and login at Accessibility 100. Accessible name verified as “contour Learning Hub home”.
- **Superseded (2026-12-19):** the custom pill lockup was replaced by the official Contour logo artwork (local vector components with navy/cream variants and accessible home link name “Contour home”). See `DESIGN.md` §2.4 and §4.1.

### ERR-05 — Check-email panel told users to retry sign-up without offering a link
- **Story:** US-AUTH-04 · **Severity:** Low (UX / dead-end copy)
- **Symptom:** `/signup?status=check-email` said “Can’t find the email? Check your spam folder or try creating the account again.” but only offered a “Go to sign in” button; no direct path back to `/signup` for a mistyped address.
- **Evidence:** Live DOM audit of the check-email panel showed only one link (`/login`).
- **Fix:** `app/(auth)/signup/page.tsx` — added a secondary “Create the account again” link to `/signup` below the primary button; updated `DESIGN.md`.
- **Retest:** Panel lists both “Go to sign in” (`/login`) and “Create the account again” (`/signup`); clicking the new link loaded the sign-up form; Lighthouse Accessibility 100 on the panel.

## 5. Automated verification (final)

| Check | Result |
| --- | --- |
| `pnpm lint` | Pass (exit 0) |
| `pnpm typecheck` | Pass (exit 0) |
| `pnpm test` | **297 passed**, 5 skipped (16 test files passed, 1 integration file skipped by default) |
| `pnpm build` | Pass (11 routes + Proxy; dynamic routes, static `_not-found`/`icon.svg`) |
| `pnpm db:test` (local Docker stack) | **70/70 pgTAP assertions PASS** |
| `pnpm test:integration` (local Docker stack) | **5/5 PASS** |
| Production headers (`next start`) | `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` present; `X-Powered-By` absent |
| Production cookies | Set-Cookie `HttpOnly; Secure; SameSite=lax; Path=/`; `document.cookie` empty; login + dashboard work with zero console errors |
| Production `NEXT_PUBLIC_SITE_URL` | `/auth/callback` missing-code redirect went to `https://app.example.test/login?error=confirmation` |
| Lighthouse | Accessibility/Best Practices/SEO/Agentic Browsing all **100** on landing (desktop + mobile), login, check-email, dashboard, admin register, booking form |

## 6. Live data checks performed

- **Pagination:** added 28 tagged rows for Mia (22 scheduled, 4 completed, 2 cancelled) to exercise 20-row pages, ordering across pages, out-of-range page and aggregate counts. Verified page 1/2 contents, footer text/links, disabled boundaries, invalid `?page=abc` fallback, and `/admin` paging with 38–40 total rows.
- **Lifecycle:** created bookings via the UI and API; exercised complete, incomplete, reschedule (including reopening a completed booking), cancel, keep-confirmation, terminal locked cards, stale 409 conflicts (toggle and reschedule), offline network failures (toggle and booking form), and server field-error mapping.
- **API hardening:** real SSR session cookies generated with `@supabase/ssr` used against the Route Handlers for all status codes (200/201/400/401/403/404/405/409/413/415/422/429), paginated reads, past-end fallback, and Origin/Content-Type/size checks.
- **Rate limits:** counted real `consume_rate_limit` calls to verify 30 create and 120 update attempts per user per hour, then confirmed live POST and PATCH return 429 with `Retry-After: 300`.
- **Database:** direct PostgREST tests for RLS/profile constraints/forged fields/delete denial; rolled-back trigger test for Auth metadata promotion; live future-time trigger on inserts and updates; RPC counts for student vs admin (own-only dashboard counts) vs anonymous denial.

## 7. Cleanup and notes

- Hosted QA data removed: `public.consultations` 0 rows, `public.rate_limit_windows` 0 rows; `auth.users` and `public.profiles` remain the three seeded demo accounts (Mia/Leo students, Admin admin).
- Local Supabase stack remains running with its clean seed; Docker CLI was not on the default shell `PATH`, so it was added for the pgTAP/integration commands.
- Hosted Supabase email sending is rate-limited/validated (`email_address_invalid` for non-deliverable domains, `over_email_send_rate_limit` quota), so live sign-up success and real confirmation-email click-through cannot be exercised against the hosted project without resetting its email quota; both code paths are verified by unit tests. This is an environment limitation, not an application failure.
- Documentation updated for the fixes and new test counts: `README.md`, `docs/architecture.md`, `DESIGN.md`, `docs/feature-status-tracker.csv`, plus this report.
- Source changes for the QA fixes: `lib/auth/actions.ts`, `lib/auth/actions.test.ts`, `app/(auth)/signup/page.tsx`, `components/brand/logo.tsx`, `app/page.tsx`, `app/(app)/layout.tsx`, `components/app/app-nav.tsx`, `app/(app)/dashboard/page.tsx`.
