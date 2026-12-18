/**
 * Date/time formatting helpers shared by Server and Client Components.
 *
 * Stored values are UTC instants (ISO strings from timestamptz). Display uses
 * Intl with an explicit locale and timezone; callers pass the booking or
 * organisation timezone so server and browser render identical markup. Wall
 * clock conversion helpers live in `lib/scheduling/zoned.ts`.
 */

export function formatDateTime(
  iso: string,
  locale?: string,
  timeZone?: string,
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Invalid date";

  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

export function formatDayNumber(
  iso: string,
  locale?: string,
  timeZone?: string,
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--";

  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    timeZone,
  }).format(date);
}

export function formatMonthShort(
  iso: string,
  locale?: string,
  timeZone?: string,
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "---";

  return new Intl.DateTimeFormat(locale, {
    month: "short",
    timeZone,
  }).format(date);
}
