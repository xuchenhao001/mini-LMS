import { describe, expect, it } from "vitest";

import {
  formatDateTime,
  formatDayNumber,
  formatMonthShort,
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

  it("formats in Australian English for the booking display locale", () => {
    expect(formatDateTime(iso, "en-AU", "Australia/Melbourne")).toContain(
      "Sat, 15 June 2030",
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
