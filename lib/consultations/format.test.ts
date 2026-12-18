import { describe, expect, it } from "vitest";

import {
  dateTimeLocalToIso,
  formatDateTime,
  formatDayNumber,
  formatMonthShort,
  toDateTimeLocalValue,
} from "@/lib/consultations/format";

describe("formatDateTime", () => {
  const iso = "2030-06-15T10:30:00.000Z";

  it("formats in a supplied locale and timezone deterministically", () => {
    expect(formatDateTime(iso, "en-US", "Australia/Melbourne")).toBe(
      "Sat, Jun 15, 2030, 8:30 PM",
    );
    expect(formatDateTime(iso, "en-US", "UTC")).toBe(
      "Sat, Jun 15, 2030, 10:30 AM",
    );
  });

  it("handles a date that crosses the day boundary in another timezone", () => {
    expect(formatDateTime(iso, "en-US", "Pacific/Honolulu")).toBe(
      "Sat, Jun 15, 2030, 12:30 AM",
    );
    expect(formatDateTime("2030-06-15T23:30:00.000Z", "en-US", "Asia/Tokyo")).toBe(
      "Sun, Jun 16, 2030, 8:30 AM",
    );
  });

  it("returns a safe fallback for invalid input", () => {
    expect(formatDateTime("not-a-date")).toBe("Invalid date");
    expect(formatDateTime("")).toBe("Invalid date");
  });
});

describe("formatDayNumber and formatMonthShort", () => {
  const iso = "2030-06-15T10:30:00.000Z";

  it("formats the day and month with an explicit timezone", () => {
    expect(formatDayNumber(iso, "en-US", "UTC")).toBe("15");
    expect(formatMonthShort(iso, "en-US", "UTC")).toBe("Jun");
  });

  it("can fall on a different day in another timezone", () => {
    expect(formatDayNumber(iso, "en-US", "Pacific/Honolulu")).toBe("15");
    expect(formatDayNumber("2030-06-15T23:30:00.000Z", "en-US", "Asia/Tokyo")).toBe(
      "16",
    );
  });

  it("returns safe placeholders for invalid input", () => {
    expect(formatDayNumber("not-a-date", "en-US", "UTC")).toBe("--");
    expect(formatMonthShort("not-a-date", "en-US", "UTC")).toBe("---");
  });
});

describe("datetime-local conversion", () => {
  it("round-trips a local input value through a UTC ISO instant", () => {
    const localValue = "2030-06-15T20:30";
    const iso = dateTimeLocalToIso(localValue);

    expect(iso).not.toBeNull();
    if (iso) {
      expect(iso.endsWith("Z")).toBe(true);
      expect(toDateTimeLocalValue(iso)).toBe(localValue);
    }
  });

  it("pads single-digit months, days, hours and minutes", () => {
    const localDate = new Date(2030, 0, 5, 9, 7);
    expect(toDateTimeLocalValue(localDate)).toBe("2030-01-05T09:07");
  });

  it("accepts an ISO instant string and formats it as a local input value", () => {
    const iso = "2030-01-05T09:07:00.000Z";
    const local = new Date(iso);
    const pad = (part: number) => String(part).padStart(2, "0");
    const expected = `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}T${pad(local.getHours())}:${pad(local.getMinutes())}`;

    expect(toDateTimeLocalValue(iso)).toBe(expected);
  });

  it("returns null for empty or invalid values", () => {
    expect(dateTimeLocalToIso("")).toBeNull();
    expect(dateTimeLocalToIso("not-a-date")).toBeNull();
    expect(toDateTimeLocalValue("not-a-date")).toBe("");
    expect(toDateTimeLocalValue(new Date("not-a-date"))).toBe("");
  });
});
