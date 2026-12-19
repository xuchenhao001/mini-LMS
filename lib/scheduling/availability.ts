import {
  type SchedulingPolicy,
  validateBookingSchedule,
} from "@/lib/scheduling/policy";
import { isoWeekdayOfDate } from "@/lib/scheduling/calendar";
import {
  calendarDateToString,
  getAvailableTimeSlots,
  isCalendarDateSelectable,
} from "@/lib/scheduling/slots";
import {
  localStartToInstant,
  parseLocalStart,
} from "@/lib/scheduling/zoned";

export type AvailabilityRule = {
  weekday: number;
  start_local: string;
  end_local: string;
};

type TimeBlock = {
  starts_at: string;
  ends_at: string;
};

export type TutorBookingContext = {
  id: string;
  display_name: string;
  rules: AvailabilityRule[];
  time_off: TimeBlock[];
  busy: TimeBlock[];
};

export type AvailabilityWindow = Pick<
  TutorBookingContext,
  "rules" | "time_off" | "busy"
>;

const pad = (value: number) => String(value).padStart(2, "0");

function endLocalTime(localStart: string, durationMinutes: number): string | null {
  const parts = parseLocalStart(localStart);
  if (!parts) return null;
  const startMinutes = parts.hour * 60 + parts.minute;
  const endMinutes = startMinutes + durationMinutes;
  if (endMinutes > 24 * 60) return null;
  return `${pad(Math.floor(endMinutes / 60))}:${pad(endMinutes % 60)}`;
}

/** Purely validates a local slot against one tutor's availability/leave/bookings. */
export function slotWithinTutorAvailability(
  localStart: string,
  timeZone: string,
  durationMinutes: number,
  availability: AvailabilityWindow,
): boolean {
  const parts = parseLocalStart(localStart);
  if (!parts) return false;
  const localDate = localStart.slice(0, 10);
  const weekday = isoWeekdayOfDate(localDate);
  const startLocal = localStart.slice(11, 16);
  const endLocal = endLocalTime(localStart, durationMinutes);
  if (!endLocal) return false;

  const covered = availability.rules.some(
    (rule) =>
      rule.weekday === weekday &&
      rule.start_local <= startLocal &&
      rule.end_local >= endLocal,
  );
  if (!covered) return false;

  const resolution = localStartToInstant(localStart, timeZone);
  if (!resolution.ok) return false;
  const startMs = Date.parse(resolution.iso);
  const endMs = startMs + durationMinutes * 60_000;

  return [...availability.time_off, ...availability.busy].every((block) => {
    const blockStart = Date.parse(block.starts_at);
    const blockEnd = Date.parse(block.ends_at);
    if (Number.isNaN(blockStart) || Number.isNaN(blockEnd)) return true;
    return blockEnd <= startMs || blockStart >= endMs;
  });
}

export function getTutorAvailableTimeSlots(
  date: string,
  policy: SchedulingPolicy,
  availability: AvailabilityWindow,
  now: number = Date.now(),
) {
  return getAvailableTimeSlots(date, policy, now).filter((slot) =>
    slotWithinTutorAvailability(
      slot.localStart,
      policy.timeZone,
      policy.defaultDurationMinutes,
      availability,
    ),
  );
}

export function isTutorCalendarDateSelectable(
  date: Date,
  policy: SchedulingPolicy,
  availability: AvailabilityWindow,
  now: number = Date.now(),
): boolean {
  if (!isCalendarDateSelectable(date, policy, now)) return false;
  return (
    getTutorAvailableTimeSlots(
      calendarDateToString(date),
      policy,
      availability,
      now,
    ).length > 0
  );
}

/** Validates a committed booking value against org policy and tutor availability. */
export function validateTutorSlot(
  value: string,
  policy: SchedulingPolicy,
  availability: AvailabilityWindow,
  now: number = Date.now(),
): string | null {
  if (!value) return "Choose a date and time.";
  const resolution = localStartToInstant(value, policy.timeZone);
  if (!resolution.ok) {
    return resolution.reason === "nonexistent"
      ? "That local time does not occur because of daylight saving. Choose another time."
      : "Choose a valid date and time.";
  }
  const issues = validateBookingSchedule({
    iso: resolution.iso,
    timeZone: policy.timeZone,
    durationMinutes: policy.defaultDurationMinutes,
    policy,
    now,
  });
  if (issues[0]) return issues[0].message;
  if (
    !slotWithinTutorAvailability(
      value,
      policy.timeZone,
      policy.defaultDurationMinutes,
      availability,
    )
  ) {
    return "That tutor is not available at that time. Choose another time.";
  }
  return null;
}
