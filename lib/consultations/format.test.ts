import { describe, expect, it } from "vitest";

import {
  formatDayNumber,
  formatMonthShort,
} from "@/lib/consultations/format";

describe("formatDayNumber and formatMonthShort", () => {
  const iso = "2030-06-15T10:30:00.000Z";

  it("formats the day and month with an explicit timezone", () => {
    expect(formatDayNumber(iso, "en-US", "UTC")).toBe("15");
    expect(formatMonthShort(iso, "en-US", "UTC")).toBe("Jun");
    expect(formatDayNumber(iso, "en-AU", "Australia/Melbourne")).toBe("15");
    expect(formatMonthShort(iso, "en-AU", "Australia/Melbourne")).toBe("Jun");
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
