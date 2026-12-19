import { getZonedParts } from "@/lib/scheduling/zoned";

export type SchedulingPolicy = {
  timeZone: string;
  openTime: string; // HH:mm
  closeTime: string; // HH:mm
  openWeekdays: number[]; // ISO weekday 1..7
  minNoticeMinutes: number;
  maxHorizonDays: number;
  defaultDurationMinutes: number;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  slotStepMinutes: number;
};

export type SchedulingSettingsRow = {
  id: boolean;
  time_zone: string;
  open_time: string;
  close_time: string;
  open_weekdays: number[];
  min_notice_minutes: number;
  max_horizon_days: number;
  default_duration_minutes: number;
  min_duration_minutes: number;
  max_duration_minutes: number;
  slot_step_minutes: number;
};

export const DEFAULT_SCHEDULING_POLICY: SchedulingPolicy = {
  timeZone: "Australia/Melbourne",
  openTime: "08:00",
  closeTime: "20:00",
  openWeekdays: [1, 2, 3, 4, 5, 6],
  minNoticeMinutes: 60,
  maxHorizonDays: 180,
  defaultDurationMinutes: 60,
  minDurationMinutes: 30,
  maxDurationMinutes: 120,
  slotStepMinutes: 15,
};

export const PAST_SCHEDULE_MESSAGE = "Choose a date and time in the future.";
export const OUTSIDE_HOURS_MESSAGE = "Choose a time during consultation hours.";
export const OUTSIDE_DAYS_MESSAGE =
  "Choose a day when consultations are available.";
export const OVERLAP_MESSAGE =
  "You already have a consultation at that time.";
export const INVALID_LOCAL_TIME_MESSAGE = "Choose a valid date and time.";
export const NONEXISTENT_LOCAL_TIME_MESSAGE =
  "That local time does not occur because of daylight saving. Choose another time.";
export const INVALID_TIME_ZONE_MESSAGE = "Choose a valid time zone.";

export function minNoticeMessage(minutes: number): string {
  return `Choose a time at least ${minutes} minutes from now.`;
}

export function maxHorizonMessage(days: number): string {
  return `Choose a date within the next ${days} days.`;
}

/** Converts the snake_case database row into the camelCase policy used by app code. */
export function schedulingPolicyFromRow(
  row: SchedulingSettingsRow | null | undefined,
): SchedulingPolicy {
  if (!row) return DEFAULT_SCHEDULING_POLICY;
  return {
    timeZone: row.time_zone,
    openTime: row.open_time.slice(0, 5),
    closeTime: row.close_time.slice(0, 5),
    openWeekdays: [...row.open_weekdays].sort((a, b) => a - b),
    minNoticeMinutes: row.min_notice_minutes,
    maxHorizonDays: row.max_horizon_days,
    defaultDurationMinutes: row.default_duration_minutes,
    minDurationMinutes: row.min_duration_minutes,
    maxDurationMinutes: row.max_duration_minutes,
    slotStepMinutes: row.slot_step_minutes,
  };
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function durationForPolicy(policy: SchedulingPolicy): number {
  return policy.defaultDurationMinutes;
}

type BookingPolicyIssue = {
  field: "scheduledAt";
  message: string;
};

/**
 * Applies the organisation's booking policy to an already resolved instant.
 * This mirrors the database trigger; the database remains the final authority.
 */
export function validateBookingSchedule(options: {
  iso: string;
  timeZone: string;
  durationMinutes: number;
  policy: SchedulingPolicy;
  now?: number;
}): BookingPolicyIssue[] {
  const { iso, timeZone, durationMinutes, policy } = options;
  const now = options.now ?? Date.now();
  const instantMs = Date.parse(iso);
  if (Number.isNaN(instantMs)) {
    return [{ field: "scheduledAt", message: INVALID_LOCAL_TIME_MESSAGE }];
  }

  if (instantMs <= now) {
    return [{ field: "scheduledAt", message: PAST_SCHEDULE_MESSAGE }];
  }

  if (instantMs < now + policy.minNoticeMinutes * 60_000) {
    return [
      {
        field: "scheduledAt",
        message: minNoticeMessage(policy.minNoticeMinutes),
      },
    ];
  }

  if (instantMs > now + policy.maxHorizonDays * 86_400_000) {
    return [
      {
        field: "scheduledAt",
        message: maxHorizonMessage(policy.maxHorizonDays),
      },
    ];
  }

  if (
    durationMinutes < policy.minDurationMinutes ||
    durationMinutes > policy.maxDurationMinutes
  ) {
    return [
      { field: "scheduledAt", message: "Choose a valid consultation duration." },
    ];
  }

  const local = getZonedParts(iso, timeZone);
  if (!local) {
    return [
      { field: "scheduledAt", message: INVALID_TIME_ZONE_MESSAGE },
    ];
  }

  if (!policy.openWeekdays.includes(local.weekday)) {
    return [{ field: "scheduledAt", message: OUTSIDE_DAYS_MESSAGE }];
  }

  const startMinutes = local.hour * 60 + local.minute;
  const endMinutes = startMinutes + durationMinutes;
  if (
    startMinutes < toMinutes(policy.openTime) ||
    endMinutes > toMinutes(policy.closeTime)
  ) {
    return [{ field: "scheduledAt", message: OUTSIDE_HOURS_MESSAGE }];
  }

  return [];
}

type ScheduleViolationMapping = {
  code: "validation_error" | "conflict";
  status: 409 | 422;
  message: string;
  constraint: string;
};

/**
 * Maps a Postgres booking-policy trigger error to an API response shape.
 * Returns null when the error is not a recognised scheduling violation.
 */
export function mapScheduleDatabaseError(error: {
  code?: string | null;
  message?: string | null;
} | null | undefined): ScheduleViolationMapping | null {
  if (!error) return null;
  const code = error.code ?? "";
  const message = error.message ?? "";

  if (/consultations_no_tutor_overlap|already booked at that time/i.test(message)) {
    return {
      code: "conflict",
      status: 409,
      message: "That tutor is already booked at that time.",
      constraint: "consultations_no_tutor_overlap",
    };
  }
  if (
    code === "23P01" ||
    /consultations_no_student_overlap|already have a consultation/i.test(message)
  ) {
    return {
      code: "conflict",
      status: 409,
      message: OVERLAP_MESSAGE,
      constraint: "consultations_no_student_overlap",
    };
  }
  if (code !== "23514") return null;

  if (/tutor/i.test(message)) {
    return {
      code: "validation_error",
      status: 422,
      message,
      constraint: "consultations_tutor_policy",
    };
  }
  if (/future/i.test(message)) {
    return {
      code: "validation_error",
      status: 422,
      message: PAST_SCHEDULE_MESSAGE,
      constraint: "consultations_scheduled_at_future",
    };
  }
  if (/minutes from now/i.test(message)) {
    return {
      code: "validation_error",
      status: 422,
      message,
      constraint: "consultations_min_notice",
    };
  }
  if (/within the next \d+ days/i.test(message)) {
    return {
      code: "validation_error",
      status: 422,
      message,
      constraint: "consultations_max_horizon",
    };
  }
  if (/consultations are available/i.test(message)) {
    return {
      code: "validation_error",
      status: 422,
      message: OUTSIDE_DAYS_MESSAGE,
      constraint: "consultations_open_weekday",
    };
  }
  if (/consultation hours/i.test(message)) {
    return {
      code: "validation_error",
      status: 422,
      message: OUTSIDE_HOURS_MESSAGE,
      constraint: "consultations_open_hours",
    };
  }
  if (/valid time zone/i.test(message)) {
    return {
      code: "validation_error",
      status: 422,
      message: INVALID_TIME_ZONE_MESSAGE,
      constraint: "consultations_time_zone_iana",
    };
  }
  if (/valid consultation duration/i.test(message)) {
    return {
      code: "validation_error",
      status: 422,
      message: "Choose a valid consultation duration.",
      constraint: "consultations_duration_policy",
    };
  }
  return null;
}
