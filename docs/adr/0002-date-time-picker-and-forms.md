# ADR 0002 — Composed shadcn date-time picker and shared form fields

Date: 2026-12-19
Status: Accepted

## Context

shadcn/ui does not publish an official timezone-aware date-time picker. Its
documented Date Picker is a composition of `Popover` + `Calendar`
(`react-day-picker`) and handles dates only. The app also duplicated form-field
markup and Tailwind class strings across login, signup, booking and reschedule
forms, and had no browser-level tests for interactive controls.

## Decision

1. Generate the shadcn `popover`, `calendar` and `field` primitives through the
   CLI using the existing `radix-nova` style. We own these copied-in files.
2. Build one composed `DateTimePicker` (`components/consultations/date-time-picker.tsx`)
   used by both booking and reschedule:
   - the trigger is a styled shadcn `Button` with accessible name built from
     the field label plus the formatted selected value;
   - the popover is labelled (`aria-label="Choose a date and time"`) and opens
     a shadcn `Calendar` whose disabled days come from `lib/scheduling/slots.ts`
     (open weekdays, horizon, notice, DST-aware availability);
   - available start times are rendered as an accessible pressed-state button
     group; selecting a time commits `YYYY-MM-DDTHH:mm` and closes the popover;
   - timezone abbreviation and policy summary are shown in the popover footer;
   - focus returns to the trigger on Escape/close, and the popover has no axe
     violations.
3. Introduce `components/ui/form-field.tsx` (`FormField`, `fieldControlClass`,
   `fieldTextareaClass`) wrapping the shadcn `Field` primitives. Every form
   (login, signup, booking, reschedule) uses it for label/control/hint/error
   wiring and `aria-describedby`/`aria-labelledby` ids.
4. Wall-clock conversions live in `lib/scheduling/zoned.ts` using `Intl`
   offset sampling around the target wall time (candidate UTC instants are
   round-tripped through the IANA zone), with explicit calendar-date validation.
   This rejects nonexistent DST gaps and deterministically picks the earlier
   occurrence for repeated fall-back times across Node/ICU versions and
   platforms. Components never parse a local datetime with
   `new Date("YYYY-MM-DDTHH:mm")`.

## Consequences

- Calendar runtime dependencies (`react-day-picker`, `date-fns`, `@date-fns/tz`)
  and dev test dependencies (Testing Library, jsdom, axe-core, Playwright).
- Picker behaviour is covered by jsdom component tests (including axe and
  keyboard/Escape/disabled-day checks) and Playwright E2E at 1440px and 390px
  in Melbourne and New York browser timezones.
- Labels for button-based controls use `aria-labelledby` pointing at the label
  and value so the accessible name includes both the field name and selection.
