import { describe, expect, it } from "vitest";

import {
  addCalendarDays,
  addCalendarMonths,
  buildCalendarRange,
  dateAndTimeToInstant,
  formatCalendarTime,
  formatCalendarTitle,
  instantToDateAndTime,
  isoWeekdayOfDate,
  parseCalendarDate,
  shiftCalendarPeriod,
  startOfWeek,
} from "@/lib/scheduling/calendar";

const MELBOURNE = "Australia/Melbourne";

describe("calendar date helpers", () => {
  it("parses real dates and rejects malformed or rolled-over dates", () => {
    expect(parseCalendarDate("2030-06-15")).toBe("2030-06-15");
    for (const value of ["", "2030-02-30", "2030-13-01", "2030-6-15", "2030-06-15T00:00", null]) {
      expect(parseCalendarDate(value), String(value)).toBeNull();
    }
  });

  it("adds days and months across month, year and leap boundaries", () => {
    expect(addCalendarDays("2030-01-31", 1)).toBe("2030-02-01");
    expect(addCalendarDays("2032-02-28", 1)).toBe("2032-02-29");
    expect(addCalendarDays("2030-12-31", 1)).toBe("2031-01-01");
    expect(addCalendarMonths("2030-01-31", 1)).toBe("2030-02-28");
    expect(addCalendarMonths("2032-01-31", 1)).toBe("2032-02-29");
    expect(addCalendarMonths("2030-03-31", -1)).toBe("2030-02-28");
  });

  it("computes ISO weekdays and Monday week starts", () => {
    expect(isoWeekdayOfDate("2030-06-15")).toBe(6);
    expect(isoWeekdayOfDate("2030-06-16")).toBe(7);
    expect(startOfWeek("2030-06-15")).toBe("2030-06-10");
    expect(startOfWeek("2030-06-16")).toBe("2030-06-10");
  });

  it("formats titles for weeks and months", () => {
    expect(formatCalendarTitle("month", "2030-06-15")).toBe("June 2030");
    expect(formatCalendarTitle("week", "2030-06-15")).toContain("10 June");
    expect(formatCalendarTitle("week", "2030-06-15")).toContain("16 June 2030");
  });

  it("shifts week and month periods deterministically", () => {
    expect(shiftCalendarPeriod("2030-06-15", "week", 1)).toBe("2030-06-22");
    expect(shiftCalendarPeriod("2030-06-15", "month", 1)).toBe("2030-07-01");
    expect(shiftCalendarPeriod("2030-01-15", "month", -1)).toBe("2029-12-01");
  });
});

describe("calendar ranges in organisation timezone", () => {
  it("builds a Monday-to-Sunday week range with UTC boundaries in winter", () => {
    const range = buildCalendarRange("week", "2030-06-15", MELBOURNE);
    expect(range.startDate).toBe("2030-06-10");
    expect(range.endDate).toBe("2030-06-16");
    // AEST is UTC+10: local midnight 10 June = 9 June 14:00Z.
    expect(range.fromIso).toBe("2030-06-09T14:00:00.000Z");
    expect(range.toIso).toBe("2030-06-16T14:00:00.000Z");
    expect(range.days).toHaveLength(7);
    expect(range.days[0]).toMatchObject({ date: "2030-06-10", weekday: 1, inCurrentMonth: true });
  });

  it("handles daylight-saving offsets in the month grid", () => {
    const range = buildCalendarRange("month", "2030-10-15", MELBOURNE);
    // October 2030 starts on a Tuesday, so the grid starts Monday 30 September.
    expect(range.startDate).toBe("2030-09-30");
    expect(range.endDate).toBe("2030-11-03");
    // DST starts 6 Oct; range spans both offsets, boundary on 30 Sep is AEST (+10).
    expect(range.fromIso).toBe("2030-09-29T14:00:00.000Z");
    expect(range.days.some((day) => !day.inCurrentMonth)).toBe(true);
    expect(range.days.filter((day) => day.inCurrentMonth)).toHaveLength(31);
    expect(range.days.length).toBeLessThanOrEqual(42);
  });

  it("falls back to today when an anchor date is invalid", () => {
    const range = buildCalendarRange("week", "not-a-date", "UTC");
    expect(parseCalendarDate(range.date)).not.toBeNull();
    expect(range.days).toHaveLength(7);
  });

  it("converts between instants and local date/time fields safely", () => {
    const local = instantToDateAndTime("2030-06-14T23:30:00.000Z", MELBOURNE);
    expect(local).toEqual({ date: "2030-06-15", time: "09:30" });
    expect(dateAndTimeToInstant("2030-06-15", "09:30", MELBOURNE)).toEqual({
      ok: true,
      iso: "2030-06-14T23:30:00.000Z",
    });
    const nonexistent = dateAndTimeToInstant("2030-10-06", "02:30", MELBOURNE);
    expect(nonexistent).toEqual({
      ok: false,
      message: "That local time does not occur because of daylight saving. Choose another time.",
    });
    expect(dateAndTimeToInstant("2030-02-30", "09:00", MELBOURNE)).toEqual({
      ok: false,
      message: "Choose a valid date.",
    });
    expect(formatCalendarTime("2030-06-14T23:30:00.000Z", MELBOURNE)).toMatch(/9:30/);
  });
});
