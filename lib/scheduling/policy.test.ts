import { describe, expect, it } from "vitest";

import {
  DEFAULT_SCHEDULING_POLICY,
  mapScheduleDatabaseError,
  maxHorizonMessage,
  minNoticeMessage,
  OUTSIDE_DAYS_MESSAGE,
  OUTSIDE_HOURS_MESSAGE,
  OVERLAP_MESSAGE,
  PAST_SCHEDULE_MESSAGE,
  schedulingPolicyFromRow,
  validateBookingSchedule,
} from "@/lib/scheduling/policy";
import { localStartToInstant } from "@/lib/scheduling/zoned";

const NOW = Date.parse("2030-01-01T00:00:00.000Z");
const POLICY = DEFAULT_SCHEDULING_POLICY;
const MELBOURNE = POLICY.timeZone;

function resolve(localStart: string) {
  const result = localStartToInstant(localStart, MELBOURNE);
  if (!result.ok) throw new Error(`Could not resolve ${localStart}`);
  return result.iso;
}

describe("schedulingPolicyFromRow", () => {
  it("normalises Postgres time strings and weekday ordering", () => {
    const policy = schedulingPolicyFromRow({
      id: true,
      time_zone: "Australia/Sydney",
      open_time: "09:00:00",
      close_time: "17:30:00",
      open_weekdays: [5, 1, 3],
      min_notice_minutes: 30,
      max_horizon_days: 90,
      default_duration_minutes: 45,
      min_duration_minutes: 15,
      max_duration_minutes: 90,
      slot_step_minutes: 10,
    });
    expect(policy).toEqual({
      timeZone: "Australia/Sydney",
      openTime: "09:00",
      closeTime: "17:30",
      openWeekdays: [1, 3, 5],
      minNoticeMinutes: 30,
      maxHorizonDays: 90,
      defaultDurationMinutes: 45,
      minDurationMinutes: 15,
      maxDurationMinutes: 90,
      slotStepMinutes: 10,
    });
    expect(schedulingPolicyFromRow(null)).toEqual(DEFAULT_SCHEDULING_POLICY);
  });
});

describe("validateBookingSchedule", () => {
  const validOptions = {
    iso: resolve("2030-06-15T09:30"),
    timeZone: MELBOURNE,
    durationMinutes: 60,
    policy: POLICY,
    now: NOW,
  };

  it("accepts a booking inside hours, notice and horizon", () => {
    expect(validateBookingSchedule(validOptions)).toEqual([]);
  });

  it("rejects a past or exactly-now instant", () => {
    expect(
      validateBookingSchedule({
        ...validOptions,
        iso: "2030-01-01T00:00:00.000Z",
        now: NOW,
      }),
    ).toEqual([{ field: "scheduledAt", message: PAST_SCHEDULE_MESSAGE }]);
  });

  it("enforces the minimum notice window", () => {
    const iso = new Date(NOW + 30 * 60_000).toISOString();
    expect(
      validateBookingSchedule({ ...validOptions, iso, now: NOW }),
    ).toEqual([
      {
        field: "scheduledAt",
        message: minNoticeMessage(POLICY.minNoticeMinutes),
      },
    ]);
    const atBoundary = new Date(NOW + 60 * 60_000).toISOString();
    expect(
      validateBookingSchedule({ ...validOptions, iso: atBoundary, now: NOW }),
    ).toEqual([]);
  });

  it("enforces the booking horizon", () => {
    const iso = new Date(NOW + 200 * 86_400_000).toISOString();
    expect(
      validateBookingSchedule({ ...validOptions, iso, now: NOW }),
    ).toEqual([
      {
        field: "scheduledAt",
        message: maxHorizonMessage(POLICY.maxHorizonDays),
      },
    ]);
  });

  it("rejects closed weekdays", () => {
    const sunday = resolve("2030-06-16T09:30");
    expect(
      validateBookingSchedule({ ...validOptions, iso: sunday }),
    ).toEqual([{ field: "scheduledAt", message: OUTSIDE_DAYS_MESSAGE }]);
  });

  it("rejects times outside opening hours, including overruns past close", () => {
    expect(
      validateBookingSchedule({
        ...validOptions,
        iso: resolve("2030-06-15T07:45"),
      }),
    ).toEqual([{ field: "scheduledAt", message: OUTSIDE_HOURS_MESSAGE }]);

    expect(
      validateBookingSchedule({
        ...validOptions,
        iso: resolve("2030-06-15T19:30"),
        durationMinutes: 60,
      }),
    ).toEqual([{ field: "scheduledAt", message: OUTSIDE_HOURS_MESSAGE }]);

    expect(
      validateBookingSchedule({
        ...validOptions,
        iso: resolve("2030-06-15T19:00"),
        durationMinutes: 60,
      }),
    ).toEqual([]);
  });

  it("validates duration bounds and invalid instants", () => {
    expect(
      validateBookingSchedule({
        ...validOptions,
        durationMinutes: 5,
      })[0]?.message,
    ).toContain("duration");
    expect(
      validateBookingSchedule({ ...validOptions, iso: "not-a-date" })[0]
        ?.message,
    ).toBe("Choose a valid date and time.");
    expect(
      validateBookingSchedule({
        ...validOptions,
        iso: "2030-06-15T09:30:00.000Z",
        timeZone: "Bad/Zone",
      })[0]?.message,
    ).toBe("Choose a valid time zone.");
  });
});

describe("mapScheduleDatabaseError", () => {
  it("maps overlap violations to 409 conflict with the overlap message", () => {
    expect(
      mapScheduleDatabaseError({
        code: "23P01",
        message: "You already have a consultation at that time.",
      }),
    ).toMatchObject({
      code: "conflict",
      status: 409,
      message: OVERLAP_MESSAGE,
    });
  });

  it("maps booking-policy check violations", () => {
    expect(
      mapScheduleDatabaseError({
        code: "23514",
        message: "Choose a date and time in the future.",
      }),
    ).toMatchObject({ status: 422, message: PAST_SCHEDULE_MESSAGE });
    expect(
      mapScheduleDatabaseError({
        code: "23514",
        message: "Choose a time at least 60 minutes from now.",
      }),
    ).toMatchObject({
      status: 422,
      message: "Choose a time at least 60 minutes from now.",
    });
    expect(
      mapScheduleDatabaseError({
        code: "23514",
        message: "Choose a date within the next 180 days.",
      }),
    ).toMatchObject({
      status: 422,
      message: "Choose a date within the next 180 days.",
    });
    expect(
      mapScheduleDatabaseError({
        code: "23514",
        message: "Choose a day when consultations are available.",
      }),
    ).toMatchObject({ status: 422, message: OUTSIDE_DAYS_MESSAGE });
    expect(
      mapScheduleDatabaseError({
        code: "23514",
        message: "Choose a time during consultation hours.",
      }),
    ).toMatchObject({ status: 422, message: OUTSIDE_HOURS_MESSAGE });
  });

  it("returns null for unrelated or missing errors", () => {
    expect(mapScheduleDatabaseError({ code: "23514", message: "other" })).toBeNull();
    expect(mapScheduleDatabaseError({ code: "08006", message: "timeout" })).toBeNull();
    expect(mapScheduleDatabaseError(null)).toBeNull();
  });
});
