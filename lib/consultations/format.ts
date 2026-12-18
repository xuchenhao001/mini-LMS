/**
 * Date/time helpers shared by Server and Client Components.
 *
 * Stored values are UTC instants (ISO strings from timestamptz). Display uses
 * Intl with the viewer's locale and timezone. Server and browser can be in
 * different timezones, so components that render these values use the
 * LocalDateTime / LocalDateBadge wrappers: a deterministic en-US/UTC fallback
 * is rendered during SSR and hydration, then the browser's locale/timezone is
 * applied after hydration.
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

/**
 * Converts an instant to the `YYYY-MM-DDTHH:mm` string expected by
 * `<input type="datetime-local">` in the runtime's local timezone.
 */
export function toDateTimeLocalValue(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";

  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Converts a `datetime-local` input value (interpreted in the browser's local
 * timezone) to a UTC ISO instant. Returns null when the input is empty or
 * invalid.
 */
export function dateTimeLocalToIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}
