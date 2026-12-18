# ADR 0002 — DateTimePicker and shared form fields

Status: Accepted (2026-12-19). Component behaviour and accessibility are enforced by component tests, Playwright, and architecture/design guardrails; this ADR records the judgment.

- Build one composed `DateTimePicker` from shadcn `Popover` + `Calendar` and an accessible time-slot group, shared by booking and reschedule. A native `datetime-local` input hides timezone intent and DST errors, while a date-only picker is insufficient.
- Keep conversion helpers in `lib/scheduling/zoned.ts`; components never parse wall-clock strings with `new Date()`.
- Use one `FormField` wrapper for label/control/hint/error wiring across auth, booking, and reschedule so accessible names and `aria-describedby` links stay consistent.
- Keep picker state and focus predictable: labelled trigger, pressed-state time options, disabled unavailable days/times, Escape returns focus, and timezone/policy context is visible in the footer.
