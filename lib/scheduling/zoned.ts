/**
 * Wall-clock timezone helpers shared by Server and Client Components.
 *
 * Stored instants are UTC ISO strings; a booking also records the IANA
 * timezone it was made in. Local wall-clock strings ("YYYY-MM-DDTHH:mm") are
 * only ever interpreted against an explicit IANA timezone — never against the
 * runtime's (server or browser) local timezone, and never relying on
 * platform-specific DST ambiguity behaviour.
 */

const LOCAL_START_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

type LocalStartParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** ISO weekday: 1 = Monday … 7 = Sunday. */
  weekday: number;
};

type LocalStartResolution =
  | { ok: true; iso: string }
  | { ok: false; reason: "invalid" | "nonexistent" | "invalid_time_zone" };

const pad = (value: number) => String(value).padStart(2, "0");

function formatterFor(timeZone: string): Intl.DateTimeFormat | null {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatterCache.set(timeZone, formatter);
    return formatter;
  } catch {
    return null;
  }
}

export function isValidTimeZone(value: string): boolean {
  if (!value || value.length > 64) return false;
  return formatterFor(value) !== null;
}

export function parseLocalStart(value: string): LocalStartParts | null {
  const match = LOCAL_START_PATTERN.exec(value);
  if (!match) return null;

  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);

  if (year < 1900 || year > 2200) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  // Reject calendar dates that roll over (e.g. 30 February).
  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day, hour, minute };
}

function zonedPartsAt(instantMs: number, timeZone: string): ZonedParts | null {
  const formatter = formatterFor(timeZone);
  if (!formatter) return null;

  const parts = formatter.formatToParts(new Date(instantMs));
  const values: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }

  const year = values.year;
  const month = values.month;
  const day = values.day;
  const hour = values.hour === 24 ? 0 : values.hour;
  const minute = values.minute;
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute)
  ) {
    return null;
  }

  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday: utcDay === 0 ? 7 : utcDay,
  };
}

function wallClockAt(instantMs: number, timeZone: string): string | null {
  const parts = zonedPartsAt(instantMs, timeZone);
  if (!parts) return null;
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

/** Timezone offset (local minus UTC) in minutes at a given instant. */
function offsetMinutesAt(instantMs: number, timeZone: string): number | null {
  const parts = zonedPartsAt(instantMs, timeZone);
  if (!parts) return null;
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
  );
  const truncatedInstant = Math.floor(instantMs / MINUTE_MS) * MINUTE_MS;
  return Math.round((asUtc - truncatedInstant) / MINUTE_MS);
}

/**
 * Converts an explicit wall-clock time in an IANA timezone to a UTC ISO
 * instant.
 *
 * The offset is sampled around the target wall time (covering DST
 * transitions), each distinct offset produces a candidate UTC instant, and
 * only candidates that format back to the same wall clock are accepted. This
 * rejects nonexistent spring-forward times and deterministically picks the
 * earlier occurrence for repeated fall-back times regardless of the runtime's
 * ICU/Node version.
 */
export function localStartToInstant(
  localStart: string,
  timeZone: string,
): LocalStartResolution {
  const parts = parseLocalStart(localStart);
  if (!parts) return { ok: false, reason: "invalid" };
  if (!isValidTimeZone(timeZone)) {
    return { ok: false, reason: "invalid_time_zone" };
  }

  const wallAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
  );
  const offsets = new Set<number>();
  // Sample offsets across a ±36h window so transitions near the target time
  // (including half-hour/2-hour shifts) yield all candidate offsets.
  for (const hours of [-36, -24, -12, 0, 12, 24, 36]) {
    const offset = offsetMinutesAt(wallAsUtc + hours * HOUR_MS, timeZone);
    if (offset !== null) offsets.add(offset);
  }
  if (offsets.size === 0) return { ok: false, reason: "invalid_time_zone" };

  const candidates: number[] = [];
  for (const offset of offsets) {
    const candidate = wallAsUtc - offset * MINUTE_MS;
    if (wallClockAt(candidate, timeZone) === localStart) {
      candidates.push(candidate);
    }
  }
  if (candidates.length === 0) {
    return { ok: false, reason: "nonexistent" };
  }

  // For repeated fall-back times, the earlier occurrence has the larger UTC
  // offset and therefore the smaller UTC timestamp.
  return { ok: true, iso: new Date(Math.min(...candidates)).toISOString() };
}

/** Formats a UTC ISO instant as "YYYY-MM-DDTHH:mm" in the given IANA timezone. */
export function instantToLocalStart(iso: string, timeZone: string): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime()) || !isValidTimeZone(timeZone)) return "";
  return wallClockAt(instant.getTime(), timeZone) ?? "";
}

/** Extracts wall-clock calendar parts of an instant in an IANA timezone. */
export function getZonedParts(iso: string, timeZone: string): ZonedParts | null {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return null;
  if (!isValidTimeZone(timeZone)) return null;
  return zonedPartsAt(instant.getTime(), timeZone);
}

/** Short timezone label such as "AEST" / "AEDT" for the instant and zone. */
export function getTimeZoneAbbreviation(
  iso: string,
  timeZone: string,
  locale = "en-AU",
): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime()) || !isValidTimeZone(timeZone)) return "";

  try {
    const part = new Intl.DateTimeFormat(locale, {
      timeZone,
      timeZoneName: "short",
    })
      .formatToParts(instant)
      .find((candidate) => candidate.type === "timeZoneName");
    return part?.value ?? timeZone;
  } catch {
    return timeZone;
  }
}

/** Formats a wall-clock datetime for display, e.g. "Sat, 15 Jun 2030, 9:30 am AEST". */
export function formatZonedDateTime(
  iso: string,
  timeZone: string,
  locale = "en-AU",
): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime()) || !isValidTimeZone(timeZone)) {
    return "Invalid date";
  }
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(instant);
}
