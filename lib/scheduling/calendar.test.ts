import { describe, expect, it } from "vitest";

import {
  addCalendarDays,
  addCalendarMonths,
  buildCalendarRange,
  dateAndTimeToInstant,
  formatCalendarTime,
  formatCalendarTimeOfDay,
  formatCalendarTimeRange,
  formatCalendarTimeWindow,
  formatCalendarTitle,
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

  it("converts local date/time fields to instants safely", () => {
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

  it("formats compact 12-hour ranges without repeating a shared meridiem", () => {
    // 5:00 pm–6:00 pm Melbourne (AEST, UTC+10).
    expect(
      formatCalendarTimeRange(
        "2030-06-15T07:00:00.000Z",
        "2030-06-15T08:00:00.000Z",
        MELBOURNE,
      ),
    ).toBe("5:00–6:00\u00a0pm");
    // 11:30 am–1:00 pm crosses midday, so both markers stay.
    expect(
      formatCalendarTimeRange(
        "2030-06-15T01:30:00.000Z",
        "2030-06-15T03:00:00.000Z",
        MELBOURNE,
      ),
    ).toBe("11:30\u00a0am–1:00\u00a0pm");
    // In AEDT (UTC+11) the same UTC evening is the following Melbourne morning.
    expect(
      formatCalendarTimeRange(
        "2030-10-06T15:30:00.000Z",
        "2030-10-06T16:30:00.000Z",
        MELBOURNE,
      ),
    ).toBe("2:30–3:30\u00a0am");
  });

  it("formats local availability windows in the same 12-hour style", () => {
    expect(formatCalendarTimeOfDay("00:00")).toBe("12:00 am");
    expect(formatCalendarTimeOfDay("12:00")).toBe("12:00 pm");
    expect(formatCalendarTimeOfDay("08:00")).toBe("8:00 am");
    expect(formatCalendarTimeWindow("08:00", "20:00")).toBe(
      "8:00\u00a0am–8:00\u00a0pm",
    );
    expect(formatCalendarTimeWindow("09:00", "12:00")).toBe(
      "9:00\u00a0am–12:00\u00a0pm",
    );
    // Malformed values are left untouched rather than rendering "Invalid Date".
    expect(formatCalendarTimeOfDay("bad")).toBe("bad");
  });
});
