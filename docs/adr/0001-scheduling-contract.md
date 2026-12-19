# ADR 0001 — Scheduling contract and timezone model

Status: Accepted (2026-12-19). The enforced rules live in the scheduling migration, pgTAP tests, scheduling unit tests, API route tests, and OpenAPI contract; this ADR records why the model was chosen.

- Store the booking's UTC instant (`scheduled_at`) together with the IANA `time_zone` and `duration_minutes` it was made in. UTC alone loses the intended wall clock; wall clock alone is ambiguous across DST.
- Accept a wall-clock `localStart` plus `timeZone` at the API, never a pre-resolved instant. Resolve with explicit DST handling: reject nonexistent spring-forward times and choose the earlier occurrence for repeated fall-back times, independent of runtime locale/ICU ambiguity.
- Keep one policy row in `scheduling_settings` as the single source for timezone, opening hours, notice, horizon, duration bounds, and slot step, enforced both in the API for field errors and in a database trigger for defense in depth, including per-student overlap exclusion.
- Make booking creation retry-safe with per-user idempotency keys stored server-side; browsers reuse a key across retries of the same logical attempt.
- Display times only in an explicit zone (the booking's zone), with deterministic locale output on server and client; never rely on the viewer's device timezone or a UTC fallback render.
- ADR 0003 extends this model with tutor-specific availability, assignment, leave and cover while keeping `scheduling_settings` as the outer organisation constraint.
