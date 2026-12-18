/**
 * Calendar-badge formatting helpers used by `LocalDateBadge`.
 *
 * Stored values are UTC instants (ISO strings from timestamptz). Callers pass
 * the booking/organisation timezone and a fixed locale so server and browser
 * render identical markup. Full zoned date/time rendering lives in
 * `lib/scheduling/zoned.ts`.
 */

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
