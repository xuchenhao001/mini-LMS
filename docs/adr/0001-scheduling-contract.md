# ADR 0001 — Scheduling contract, timezone model and booking policy

Date: 2026-12-19
Status: Accepted (breaking API and schema change)

## Context

The original booking form and reschedule dialog used native
`<input type="datetime-local">` fields and submitted an ISO instant. The
database stored only `scheduled_at` with a trigger rejecting past timestamps.
That left several correctness gaps:

- the intended wall-clock timezone was never recorded, so rendering used the
  viewer's device timezone (or a UTC fallback before hydration);
- `new Date("YYYY-MM-DDTHH:mm")` silently normalises nonexistent DST times and
  picks an arbitrary offset for repeated fall-back hours;
- any future instant was accepted: no opening hours, minimum notice, booking
  horizon, duration or duplicate/overlap protection;
- retried create requests could double-book.

## Decision

1. **Storage and wire model.** `scheduled_at timestamptz` remains the single
   authoritative UTC instant. Consultations also store `time_zone` (validated
   IANA zone the booking was made in) and `duration_minutes`.
2. **API contract.** Create and reschedule accept a wall-clock `localStart`
   (`YYYY-MM-DDTHH:mm`) plus an IANA `timeZone`. The server resolves it to UTC
   with IANA `Intl` offset sampling (candidate round-trip validation);
   nonexistent spring-forward times are rejected with a specific 422 error and
   repeated fall-back times resolve deterministically to the earlier occurrence. A legacy `scheduledAt` body is rejected.
3. **Single policy source.** `public.scheduling_settings` holds one row:
   `time_zone` (default `Australia/Melbourne`), opening hours (default
   Mon–Sat 08:00–20:00), minimum notice (60 minutes), maximum horizon
   (180 days), duration bounds (default/min 30/max 120 minutes) and slot step
   (15 minutes). Signed-in clients read it only through the
   `get_scheduling_settings()` RPC; it is changed by trusted SQL only.
4. **Defense in depth.** The `enforce_consultation_policy` trigger enforces the
   same rules for authenticated writes, including per-student overlap exclusion
   (`23P01` for overlapping active `scheduled` rows) and timezone validity.
   The API pre-validates with the same policy so users get field-level errors.
   Trusted/owner seed writes without an end-user JWT skip user-policy checks.
   Status-only updates (complete/incomplete/cancel) do not fire the schedule
   trigger, so reopening a past completed consultation is still allowed.
5. **Idempotency.** `POST /api/consultations` accepts an `Idempotency-Key`
   header (≤ 200 chars). Keys are scoped to the authenticated user, stored
   server-side, and replays return the original booking with `200` instead of
   inserting again. The browser generates one key per logical attempt and
   reuses it after network/5xx failures.
6. **Presentation contract.** Display always specifies a zone. The booking and
   dashboard treat the stored booking timezone as the primary display zone and
   render deterministic Australian English markup on both server and client —
   no UTC fallback flash or hydration swap. A `datetime-local` input is no
   longer used anywhere.

## Consequences

- Existing rows are backfilled with the default timezone/duration by the
  migration defaults; no data loss.
- API consumers sending `scheduledAt` must switch to `localStart` + `timeZone`.
- Policy changes are made in `public.scheduling_settings` (trusted SQL); the
  API and UI read the updated values on the next request, and the database
  trigger enforces them immediately.
- If product needs tutor-specific availability or real slot inventory, add a
  new migration/table and keep this policy as the outer constraint.
