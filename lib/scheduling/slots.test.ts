import { describe, expect, it } from "vitest";

import {
  DEFAULT_SCHEDULING_POLICY,
  type SchedulingPolicy,
} from "@/lib/scheduling/policy";
import {
  calendarDateFromString,
  calendarDateToString,
  formatTimeLabel,
  formatWeekdayList,
  getAvailableTimeSlots,
  horizonEndDateInPolicy,
  isCalendarDateSelectable,
  policyHoursSummary,
  todayInPolicy,
} from "@/lib/scheduling/slots";

const POLICY = DEFAULT_SCHEDULING_POLICY;
// Saturday 1 June 2030, 10:00 am Australia/Melbourne.
const NOW = Date.parse("2030-06-01T00:00:00.000Z");

describe("calendar date helpers", () => {
  it("round-trips calendar dates without UTC shifting", () => {
    const date = calendarDateFromString("2030-06-15");
    expect(date).toBeDefined();
    expect(calendarDateToString(date!)).toBe("2030-06-15");
    expect(calendarDateFromString("2030-02-30")).toBeUndefined();
    expect(calendarDateFromString("not-a-date")).toBeUndefined();
  });

  it("derives today and horizon dates in the policy timezone", () => {
    expect(todayInPolicy(POLICY, NOW)).toBe("2030-06-01");
    expect(horizonEndDateInPolicy(POLICY, NOW)).toBe("2030-11-28");
    // 2030-06-14T23:30Z is already 15 June in Melbourne.
    expect(todayInPolicy(POLICY, Date.parse("2030-06-14T23:30:00.000Z"))).toBe(
      "2030-06-15",
    );
  });
});

describe("getAvailableTimeSlots", () => {
  it("generates policy-compliant slots on an open day", () => {
    const slots = getAvailableTimeSlots("2030-06-15", POLICY, NOW);
    expect(slots[0]).toMatchObject({
      localStart: "2030-06-15T08:00",
      time: "08:00",
      iso: "2030-06-14T22:00:00.000Z",
    });
    expect(slots.at(-1)).toMatchObject({
      localStart: "2030-06-15T19:00",
      time: "19:00",
      iso: "2030-06-15T09:00:00.000Z",
    });
    expect(slots).toHaveLength(45); // 08:00–19:00 in 15-minute steps
    expect(slots[0].label).toMatch(/8:00/);
  });

  it("excludes slots inside the minimum notice window on today", () => {
    const slots = getAvailableTimeSlots("2030-06-01", POLICY, NOW);
    expect(slots.some((slot) => slot.localStart === "2030-06-01T10:45")).toBe(false);
    expect(slots.some((slot) => slot.localStart === "2030-06-01T11:00")).toBe(true);
  });

  it("returns no slots on closed weekdays, outside the horizon or before today", () => {
    expect(getAvailableTimeSlots("2030-06-02", POLICY, NOW)).toEqual([]); // Sunday
    expect(getAvailableTimeSlots("2030-05-31", POLICY, NOW)).toEqual([]);
    expect(getAvailableTimeSlots("2031-01-01", POLICY, NOW)).toEqual([]);
    expect(getAvailableTimeSlots("bad-date", POLICY, NOW)).toEqual([]);
  });

  it("skips nonexistent daylight-saving local times", () => {
    const dstPolicy: SchedulingPolicy = {
      ...POLICY,
      openWeekdays: [1, 2, 3, 4, 5, 6, 7],
      openTime: "01:00",
      closeTime: "04:00",
      defaultDurationMinutes: 30,
      minDurationMinutes: 15,
      maxDurationMinutes: 120,
      slotStepMinutes: 15,
    };
    const now = Date.parse("2030-10-01T00:00:00.000Z");
    const slots = getAvailableTimeSlots("2030-10-06", dstPolicy, now);
    const starts = slots.map((slot) => slot.time);
    expect(starts).toContain("01:45");
    expect(starts).toContain("03:00");
    expect(starts).not.toContain("02:00");
    expect(starts).not.toContain("02:15");
    expect(starts).not.toContain("02:30");
    expect(starts).not.toContain("02:45");
  });
});

describe("isCalendarDateSelectable", () => {
  it("accepts open days with slots and rejects disabled days", () => {
    expect(
      isCalendarDateSelectable(calendarDateFromString("2030-06-15")!, POLICY, NOW),
    ).toBe(true);
    expect(
      isCalendarDateSelectable(calendarDateFromString("2030-06-02")!, POLICY, NOW),
    ).toBe(false); // Sunday
    expect(
      isCalendarDateSelectable(calendarDateFromString("2030-05-31")!, POLICY, NOW),
    ).toBe(false);
    expect(
      isCalendarDateSelectable(calendarDateFromString("2030-06-01")!, POLICY, NOW),
    ).toBe(true); // today still has slots after 11:00
  });
});

describe("display helpers", () => {
  it("formats time labels, weekday lists and policy summaries", () => {
    expect(formatTimeLabel("09:30")).toMatch(/9:30/);
    expect(formatWeekdayList([1, 2, 3, 4, 5, 6])).toBe("Mon–Sat");
    expect(formatWeekdayList([1, 3, 5])).toBe("Mon, Wed, Fri");
    expect(formatWeekdayList([7])).toBe("Sun");
    expect(policyHoursSummary(POLICY)).toMatch(/Mon–Sat/);
    expect(policyHoursSummary(POLICY)).toMatch(/8:00/);
  });
});
