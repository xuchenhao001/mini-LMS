import { describe, expect, it } from "vitest";

import {
  formatZonedDateTime,
  getTimeZoneAbbreviation,
  getZonedParts,
  instantToLocalStart,
  isValidTimeZone,
  localStartToInstant,
  parseLocalStart,
} from "@/lib/scheduling/zoned";

const MELBOURNE = "Australia/Melbourne";
const NEW_YORK = "America/New_York";

describe("timezone validation and wall-clock parsing", () => {
  it("accepts real IANA timezones and rejects invalid ones", () => {
    expect(isValidTimeZone(MELBOURNE)).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isValidTimeZone("Australia/Melbourne; drop table")).toBe(false);
  });

  it("parses valid wall-clock strings and rejects invalid calendar values", () => {
    expect(parseLocalStart("2030-06-15T09:30")).toEqual({
      year: 2030,
      month: 6,
      day: 15,
      hour: 9,
      minute: 30,
    });
    for (const value of [
      "",
      "2030-06-15",
      "2030-06-15T09:30:00",
      "2030-02-30T09:30",
      "2030-13-01T09:00",
      "2030-06-15T24:00",
      "2030-06-15T09:60",
      " 2030-06-15T09:30",
    ]) {
      expect(parseLocalStart(value), value).toBeNull();
    }
  });

  it("handles leap years correctly", () => {
    expect(parseLocalStart("2032-02-29T09:00")).not.toBeNull();
    expect(parseLocalStart("2100-02-29T09:00")).toBeNull();
    expect(localStartToInstant("2032-02-29T09:00", MELBOURNE)).toEqual({
      ok: true,
      iso: "2032-02-28T22:00:00.000Z",
    });
  });
});

describe("localStartToInstant", () => {
  it("interprets a wall-clock time in the supplied zone, not the runtime zone", () => {
    const result = localStartToInstant("2030-06-15T09:30", MELBOURNE);
    expect(result).toEqual({ ok: true, iso: "2030-06-14T23:30:00.000Z" });

    const newYork = localStartToInstant("2030-06-15T09:30", NEW_YORK);
    expect(newYork).toEqual({ ok: true, iso: "2030-06-15T13:30:00.000Z" });
  });

  it("handles southern-hemisphere DST offsets across the year", () => {
    expect(localStartToInstant("2030-01-15T09:30", MELBOURNE)).toEqual({
      ok: true,
      iso: "2030-01-14T22:30:00.000Z",
    });
    expect(localStartToInstant("2030-06-15T09:30", MELBOURNE)).toEqual({
      ok: true,
      iso: "2030-06-14T23:30:00.000Z",
    });
  });

  it("rejects a nonexistent spring-forward local time instead of shifting it", () => {
    // Australia/Melbourne DST starts 2030-10-06: 02:00 jumps to 03:00.
    expect(localStartToInstant("2030-10-06T02:30", MELBOURNE)).toEqual({
      ok: false,
      reason: "nonexistent",
    });
    // America/New_York DST starts 2030-03-10.
    expect(localStartToInstant("2030-03-10T02:30", NEW_YORK)).toEqual({
      ok: false,
      reason: "nonexistent",
    });
  });

  it("resolves repeated fall-back local times deterministically to the earlier occurrence", () => {
    // Australia/Melbourne DST ends 2030-04-07: 03:00 AEDT returns to 02:00 AEST.
    // 02:30 occurs at +11 (15:30Z) and +10 (16:30Z); the earlier instant wins.
    expect(localStartToInstant("2030-04-07T02:30", MELBOURNE)).toEqual({
      ok: true,
      iso: "2030-04-06T15:30:00.000Z",
    });
    // America/New_York DST ends 2030-11-03: 02:00 EDT returns to 01:00 EST.
    // 01:30 occurs at -4 (05:30Z) and -5 (06:30Z); the earlier instant wins.
    expect(localStartToInstant("2030-11-03T01:30", NEW_YORK)).toEqual({
      ok: true,
      iso: "2030-11-03T05:30:00.000Z",
    });
  });

  it("handles half-hour and 45-minute offsets plus 30-minute DST transitions", () => {
    expect(localStartToInstant("2030-06-15T09:30", "Asia/Kolkata")).toEqual({
      ok: true,
      iso: "2030-06-15T04:00:00.000Z",
    });
    expect(localStartToInstant("2030-06-15T09:30", "Asia/Kathmandu")).toEqual({
      ok: true,
      iso: "2030-06-15T03:45:00.000Z",
    });
    // Australia/Lord_Howe springs forward 02:00 -> 02:30 on 2030-10-06.
    expect(localStartToInstant("2030-10-06T02:15", "Australia/Lord_Howe")).toEqual({
      ok: false,
      reason: "nonexistent",
    });
    // DST ends 2030-04-07: 01:45 occurs at +11 (14:45Z) and +10:30 (15:15Z).
    expect(localStartToInstant("2030-04-07T01:45", "Australia/Lord_Howe")).toEqual({
      ok: true,
      iso: "2030-04-06T14:45:00.000Z",
    });
  });

  it("reports invalid input and invalid timezones distinctly", () => {
    expect(localStartToInstant("", MELBOURNE)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(localStartToInstant("2030-06-15T09:30", "Not/AZone")).toEqual({
      ok: false,
      reason: "invalid_time_zone",
    });
  });
});

describe("instantToLocalStart and zoned formatting", () => {
  it("round-trips a UTC instant through a booking timezone", () => {
    expect(instantToLocalStart("2030-06-14T23:30:00.000Z", MELBOURNE)).toBe(
      "2030-06-15T09:30",
    );
    expect(instantToLocalStart("2030-01-14T22:30:00.000Z", MELBOURNE)).toBe(
      "2030-01-15T09:30",
    );
    expect(instantToLocalStart("not-a-date", MELBOURNE)).toBe("");
    expect(instantToLocalStart("2030-06-14T23:30:00.000Z", "Bad/Zone")).toBe("");
  });

  it("extracts zoned calendar parts including ISO weekday", () => {
    expect(getZonedParts("2030-06-14T23:30:00.000Z", MELBOURNE)).toEqual({
      year: 2030,
      month: 6,
      day: 15,
      hour: 9,
      minute: 30,
      weekday: 6,
    });
    expect(getZonedParts("2030-06-15T23:30:00.000Z", MELBOURNE)).toMatchObject({
      day: 16,
      weekday: 7,
    });
  });

  it("renders a deterministic zone-aware label with abbreviation", () => {
    const summer = "2030-01-14T22:30:00.000Z";
    const winter = "2030-06-14T23:30:00.000Z";
    expect(getTimeZoneAbbreviation(summer, MELBOURNE)).toBe("AEDT");
    expect(getTimeZoneAbbreviation(winter, MELBOURNE)).toBe("AEST");
    expect(formatZonedDateTime(winter, MELBOURNE)).toContain("9:30");
    expect(formatZonedDateTime(winter, MELBOURNE)).toContain("AEST");
    expect(formatZonedDateTime("bad", MELBOURNE)).toBe("Invalid date");
  });
});
