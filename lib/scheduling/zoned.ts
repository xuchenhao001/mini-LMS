import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

/**
 * Wall-clock timezone helpers shared by Server and Client Components.
 *
 * Stored instants are UTC ISO strings; a booking also records the IANA
 * timezone it was made in. Local wall-clock strings ("YYYY-MM-DDTHH:mm") are
 * only ever interpreted against an explicit IANA timezone — never against the
 * runtime's (server or browser) local timezone.
 */

export const LOCAL_START_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export type LocalStartParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** ISO weekday: 1 = Monday … 7 = Sunday. */
  weekday: number;
};

export type LocalStartResolution =
  | { ok: true; iso: string }
  | { ok: false; reason: "invalid" | "nonexistent" | "invalid_time_zone" };

export function isValidTimeZone(value: string): boolean {
  if (!value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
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

export function formatLocalStartParts(parts: LocalStartParts): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

/**
 * Converts an explicit wall-clock time in an IANA timezone to a UTC ISO
 * instant. Nonexistent local times (the DST spring-forward gap) are rejected;
 * repeated fall-back times resolve to the earlier occurrence.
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

  let zoned: TZDate;
  try {
    zoned = TZDate.tz(
      timeZone,
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
    );
  } catch {
    return { ok: false, reason: "invalid_time_zone" };
  }

  // date-fns TZDate silently shifts nonexistent local times forward; detect
  // that by round-tripping the wall-clock value in the same timezone.
  const roundTrip = format(zoned, "yyyy-MM-dd'T'HH:mm");
  if (roundTrip !== localStart) {
    return { ok: false, reason: "nonexistent" };
  }

  return { ok: true, iso: new Date(zoned.getTime()).toISOString() };
}

/** Formats a UTC ISO instant as "YYYY-MM-DDTHH:mm" in the given IANA timezone. */
export function instantToLocalStart(iso: string, timeZone: string): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime()) || !isValidTimeZone(timeZone)) return "";

  const zoned = new TZDate(instant.getTime(), timeZone);
  return format(zoned, "yyyy-MM-dd'T'HH:mm");
}

/** Extracts wall-clock calendar parts of an instant in an IANA timezone. */
export function getZonedParts(iso: string, timeZone: string): ZonedParts | null {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime()) || !isValidTimeZone(timeZone)) return null;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);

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
