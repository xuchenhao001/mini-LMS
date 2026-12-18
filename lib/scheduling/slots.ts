import {
  type SchedulingPolicy,
  validateBookingSchedule,
} from "@/lib/scheduling/policy";
import {
  getZonedParts,
  localStartToInstant,
  parseLocalStart,
} from "@/lib/scheduling/zoned";

export type TimeSlot = {
  localStart: string;
  time: string;
  label: string;
  iso: string;
};

const pad = (value: number) => String(value).padStart(2, "0");

/** Formats a device-local calendar Date (y/m/d only) as YYYY-MM-DD. */
export function calendarDateToString(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Builds a device-local midnight Date from YYYY-MM-DD (calendar date only). */
export function calendarDateFromString(date: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const calendarCheck = new Date(year, month - 1, day);
  if (
    calendarCheck.getFullYear() !== year ||
    calendarCheck.getMonth() !== month - 1 ||
    calendarCheck.getDate() !== day
  ) {
    return undefined;
  }
  return calendarCheck;
}

function isoWeekday(date: Date): number {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

export function todayInPolicy(
  policy: SchedulingPolicy,
  now: number = Date.now(),
): string {
  const parts = getZonedParts(new Date(now).toISOString(), policy.timeZone);
  if (!parts) return "";
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function horizonEndDateInPolicy(
  policy: SchedulingPolicy,
  now: number = Date.now(),
): string {
  const end = new Date(now + policy.maxHorizonDays * 86_400_000);
  const parts = getZonedParts(end.toISOString(), policy.timeZone);
  if (!parts) return "";
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(total: number): string {
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** Human-readable time label in Australian English, e.g. "9:00 am". */
export function formatTimeLabel(time: string): string {
  const [hours, minutes] = time.split(":").map(Number);
  const date = new Date(Date.UTC(2000, 0, 1, hours, minutes));
  return new Intl.DateTimeFormat("en-AU", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Returns bookable start times for a calendar date (YYYY-MM-DD) under the
 * supplied policy. Slots outside opening hours, inside the notice window,
 * beyond the horizon or nonexistent because of DST are omitted.
 */
export function getAvailableTimeSlots(
  date: string,
  policy: SchedulingPolicy,
  now: number = Date.now(),
): TimeSlot[] {
  if (!parseLocalStart(`${date}T00:00`)) return [];

  const openMinutes = toMinutes(policy.openTime);
  const closeMinutes = toMinutes(policy.closeTime);
  const duration = policy.defaultDurationMinutes;
  const slots: TimeSlot[] = [];

  for (
    let start = openMinutes;
    start + duration <= closeMinutes;
    start += policy.slotStepMinutes
  ) {
    const time = minutesToTime(start);
    const localStart = `${date}T${time}`;
    const resolution = localStartToInstant(localStart, policy.timeZone);
    if (!resolution.ok) continue;
    const issues = validateBookingSchedule({
      iso: resolution.iso,
      timeZone: policy.timeZone,
      durationMinutes: duration,
      policy,
      now,
    });
    if (issues.length > 0) continue;
    slots.push({
      localStart,
      time,
      label: formatTimeLabel(time),
      iso: resolution.iso,
    });
  }

  return slots;
}

/**
 * A calendar date is selectable when it falls within the horizon, is an open
 * weekday and has at least one bookable start time.
 */
export function isCalendarDateSelectable(
  date: Date,
  policy: SchedulingPolicy,
  now: number = Date.now(),
): boolean {
  if (!policy.openWeekdays.includes(isoWeekday(date))) return false;
  const dateString = calendarDateToString(date);
  const today = todayInPolicy(policy, now);
  const horizonEnd = horizonEndDateInPolicy(policy, now);
  if (!today || !horizonEnd) return false;
  if (dateString < today || dateString > horizonEnd) return false;
  return getAvailableTimeSlots(dateString, policy, now).length > 0;
}

export function formatWeekdayList(days: number[]): string {
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const sorted = [...days].sort((a, b) => a - b);
  const isConsecutive = sorted.every(
    (day, index) => index === 0 || day === sorted[index - 1] + 1,
  );
  if (sorted.length > 2 && isConsecutive) {
    return `${names[sorted[0] - 1]}–${names[sorted[sorted.length - 1] - 1]}`;
  }
  return sorted.map((day) => names[day - 1]).join(", ");
}

export function policyHoursSummary(policy: SchedulingPolicy): string {
  return `${formatWeekdayList(policy.openWeekdays)}, ${formatTimeLabel(policy.openTime)}–${formatTimeLabel(policy.closeTime)}`;
}
