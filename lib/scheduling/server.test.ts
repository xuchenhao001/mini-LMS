import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_SCHEDULING_POLICY,
  type SchedulingSettingsRow,
} from "@/lib/scheduling/policy";
import { getSchedulingPolicy } from "@/lib/scheduling/server";

const SETTINGS_ROW: SchedulingSettingsRow = {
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
};

function clientReturning(result: { data: unknown; error: unknown }) {
  return { rpc: vi.fn().mockResolvedValue(result) } as never;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("getSchedulingPolicy", () => {
  it("normalises an object response from get_scheduling_settings", async () => {
    const policy = await getSchedulingPolicy(
      clientReturning({ data: SETTINGS_ROW, error: null }),
    );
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
  });

  it("accepts a single-row array response", async () => {
    const policy = await getSchedulingPolicy(
      clientReturning({ data: [SETTINGS_ROW], error: null }),
    );
    expect(policy.timeZone).toBe("Australia/Sydney");
  });

  it("falls back to defaults and logs when the RPC fails or returns no row", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = await getSchedulingPolicy(
      clientReturning({ data: null, error: { message: "rpc down" } }),
      "unit-test",
    );
    expect(failed).toEqual(DEFAULT_SCHEDULING_POLICY);
    expect(errorSpy).toHaveBeenCalledWith(
      "Could not load scheduling settings (unit-test):",
      "rpc down",
    );

    const missing = await getSchedulingPolicy(
      clientReturning({ data: null, error: null }),
      "unit-test",
    );
    expect(missing).toEqual(DEFAULT_SCHEDULING_POLICY);
    expect(errorSpy).toHaveBeenCalledWith(
      "Could not load scheduling settings (unit-test):",
      "no row returned",
    );
  });
});
