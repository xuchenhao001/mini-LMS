# Roadmap and operational follow-ups

Items delivered in the scheduling/date-time remediation (2026-12-19):

- Composed shadcn date-time picker (Popover + Calendar + accessible time slots)
  shared by booking and reschedule; no native `datetime-local` inputs remain.
- Scheduling contract (ADR 0001): booking timezone + duration, single
  `scheduling_settings` policy, minimum notice, horizon, opening hours,
  per-student overlap prevention, database trigger enforcement and server-side
  revalidation.
- Idempotency keys for booking creation (server table/RPCs + browser retry key).
- Shared `FormField` abstraction across login, signup, booking and reschedule.
- Zone-aware deterministic time rendering (no UTC SSR fallback swap), duration
  display, and iCalendar export (`GET /api/consultations/:id/ics` + "Add to
  calendar").
- Testing pyramid: DST/policy/slot unit tests, jsdom Testing Library + axe
  component tests, Playwright E2E at 1440px and 390px across browser timezones,
  updated pgTAP (92 assertions) and PostgREST integration tests.
- CI workflow (lint, typecheck, unit, build, local Supabase pgTAP/integration,
  Playwright), Renovate configuration, ADRs, OpenAPI contract and updated docs.
- Known UX/QA debt closed: contrast failures, auth mobile heading outline,
  check-email retry link, auth error mapping, workspace/auth skip links and
  token literals.

Follow-ups that need external infrastructure, credentials or product decisions
(tracked here rather than left implicit):

1. **Transactional email and reminders.** Add a provider (Resend/Postmark/SES)
   behind a server-only mailer, queue confirmation emails with the `.ics`
   attachment, and schedule 24-hour reminders via a cron/queue worker. Requires
   verified sender domain, provider API key and bounce handling.
2. **Error tracking and metrics.** A structured reporting seam now exists at
   `lib/observability/report.ts` (used by the workspace error boundary and unit
   tested). Point it at Sentry (or OpenTelemetry), migrate the remaining
   `console.error` call sites to structured events with a request id, and add
   booking-funnel/error dashboards (policy rejections, overlap conflicts,
   idempotent replays, 5xx).
3. **Account and profile flows.** Password reset (`resetPasswordForEmail` →
   callback → update password), email change, and a profile timezone
   preference (the studio timezone remains the booking authority). Requires
   hosted Supabase email templates and redirect URL configuration.
4. **Tutor availability and slot inventory.** The current policy controls
   opening hours and student self-overlap only. If the product needs tutor
   calendars, add `tutors`, `tutor_availability`, `consultations.tutor_id`
   with slot generation, admin management UI and resource-level exclusion
   constraints.
5. **Nonce-based CSP.** The production CSP currently keeps `'unsafe-inline'`
   for Next.js RSC inline scripts/styles. Move to per-request nonces generated
   in `proxy.ts`, set the CSP on request headers and use `strict-dynamic`,
   verifying Next.js streaming/error pages under the new policy.
6. **Hosted environment rollout.** Apply
   `supabase/migrations/20261219000000_scheduling_contract.sql` to the hosted
   project before deploying the app (v2 API contract), regenerate hosted types,
   update Supabase redirect URLs if needed, and run a backup/restore drill.
7. **Release verification cadence.** Keep Playwright snapshots/artifacts in CI
   and add a manual VoiceOver/NVDA + real iOS Safari/Chrome Android pass for
   the date picker each release; review generated shadcn files periodically as
   owned source.

## Pre-booking brief assistant follow-ups (2026-12-19)

Delivered: curated `knowledge_docs`/`knowledge_chunks` catalogue (22 official
sources, 40 summary chunks), `search_knowledge_chunks()` full-text retrieval,
server-only OpenRouter adapter (`nvidia/nemotron-3.5-super-vl:free`, reasoning
disabled, JSON-schema output with graceful fallback), `POST /api/assistant/brief`
NDJSON stream, `POST /api/assistant/feedback`, the `BriefAssistant` booking-form
panel, `assistant_brief`/`assistant_feedback` rate limits, pgTAP coverage and a
Playwright smoke script (`scripts/smoke-assistant.mjs`).

Follow-ups:

1. **Hybrid retrieval.** If student phrasing misses the curated docs, add
   `pgvector` embeddings behind `retrieveSources()` and blend them with the
   existing full-text rank; the `/api/assistant/brief` contract stays unchanged.
2. **Content operations.** Add an admin/curator workflow for reviewing
   `knowledge_docs` (including `last_reviewed`) instead of editing migrations,
   plus a small evaluation fixture set of real briefs to check citation quality
   against the live model before changing prompts or sources.
3. **Hosted rollout.** Apply
   `supabase/migrations/20261219000100_assistant_knowledge_base.sql`,
   `20261219000200_assistant_rate_limit.sql` and
   `20261219000300_assistant_feedback.sql` to the hosted project, then set the
   server-only `OPENROUTER_API_KEY` (optional `OPENROUTER_MODEL`). Without the
   key the assistant runs in fallback mode (checklist + official sources).
4. **Streaming polish.** Only the `summary` streams today; if structured output
   adoption grows, stream the remaining fields with partial-JSON extraction and
   add follow-up clarifying turns (no conversation history is stored today).
