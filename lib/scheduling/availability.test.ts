import { describe, expect, it } from "vitest";

import {
  getTutorAvailableTimeSlots,
  slotWithinTutorAvailability,
  validateTutorSlot,
  type AvailabilityWindow,
} from "@/lib/scheduling/availability";
import { DEFAULT_SCHEDULING_POLICY } from "@/lib/scheduling/policy";

const MELBOURNE = "Australia/Melbourne";
const WINDOW: AvailabilityWindow = {
  rules: [{ weekday: 6, start_local: "09:00", end_local: "12:00" }],
  time_off: [],
  busy: [],
};

describe("tutor availability checks", () => {
  it("requires a matching weekday window that covers start and end", () => {
    expect(slotWithinTutorAvailability("2030-06-15T09:00", MELBOURNE, 60, WINDOW)).toBe(true);
    expect(slotWithinTutorAvailability("2030-06-15T11:30", MELBOURNE, 60, WINDOW)).toBe(false);
    expect(slotWithinTutorAvailability("2030-06-14T09:00", MELBOURNE, 60, WINDOW)).toBe(false);
    expect(slotWithinTutorAvailability("2030-06-15T08:30", MELBOURNE, 60, WINDOW)).toBe(false);
  });

  it("subtracts approved time off and existing busy intervals", () => {
    const blocked: AvailabilityWindow = {
      ...WINDOW,
      time_off: [
        {
          starts_at: "2030-06-14T23:30:00.000Z", // 09:30 local
          ends_at: "2030-06-15T00:30:00.000Z", // 10:30 local
        },
      ],
      busy: [
        {
          starts_at: "2030-06-15T01:00:00.000Z", // 11:00 local
          ends_at: "2030-06-15T02:00:00.000Z",
        },
      ],
    };
    expect(slotWithinTutorAvailability("2030-06-15T09:00", MELBOURNE, 60, blocked)).toBe(false);
    expect(slotWithinTutorAvailability("2030-06-15T10:30", MELBOURNE, 30, blocked)).toBe(true);
    expect(slotWithinTutorAvailability("2030-06-15T11:00", MELBOURNE, 60, blocked)).toBe(false);
  });

  it("filters the organisation slots down to the tutor's available times", () => {
    const slots = getTutorAvailableTimeSlots(
      "2030-06-15",
      DEFAULT_SCHEDULING_POLICY,
      WINDOW,
      Date.parse("2030-06-01T00:00:00.000Z"),
    );
    expect(slots.map((slot) => slot.time)).toEqual([
      "09:00",
      "09:15",
      "09:30",
      "09:45",
      "10:00",
      "10:15",
      "10:30",
      "10:45",
      "11:00",
    ]);
  });

  it("validates committed slot values with clear messages", () => {
    const now = Date.parse("2030-06-01T00:00:00.000Z");
    expect(validateTutorSlot("2030-06-15T09:00", DEFAULT_SCHEDULING_POLICY, WINDOW, now)).toBeNull();
    expect(validateTutorSlot("2030-06-15T12:00", DEFAULT_SCHEDULING_POLICY, WINDOW, now)).toMatch(
      /not available at that time/,
    );
    expect(
      validateTutorSlot("2030-10-06T02:30", DEFAULT_SCHEDULING_POLICY, WINDOW, now),
    ).toMatch(/daylight saving/);
    expect(validateTutorSlot("", DEFAULT_SCHEDULING_POLICY, WINDOW, now)).toBe(
      "Choose a date and time.",
    );
  });
});
