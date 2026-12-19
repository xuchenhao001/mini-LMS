import { describe, expect, it } from "vitest";

import {
  ADMIN_SUMMARY_ORDER,
  CONSULTATION_SUMMARY_META,
  HERO_SUMMARY_FIXTURE,
  STUDENT_SUMMARY_ORDER,
  summaryReconciles,
  summaryTotal,
} from "@/lib/consultations/summary";

describe("canonical consultation summary", () => {
  it("reconciles the landing-page fixture so cancelled bookings are visible", () => {
    expect(HERO_SUMMARY_FIXTURE).toEqual({
      scheduled: 2,
      completed: 1,
      cancelled: 1,
      no_show: 0,
      total: 4,
    });
    expect(summaryTotal(HERO_SUMMARY_FIXTURE)).toBe(4);
    expect(summaryReconciles(HERO_SUMMARY_FIXTURE)).toBe(true);
    expect(
      summaryReconciles({ ...HERO_SUMMARY_FIXTURE, total: 5 }),
    ).toBe(false);
  });

  it("uses one set of status labels and orders for workspace and marketing", () => {
    expect(CONSULTATION_SUMMARY_META.scheduled.label).toBe("Scheduled");
    expect(CONSULTATION_SUMMARY_META.completed.label).toBe("Completed");
    expect(CONSULTATION_SUMMARY_META.cancelled.label).toBe("Cancelled");
    expect(CONSULTATION_SUMMARY_META.no_show.label).toBe("No show");
    expect(CONSULTATION_SUMMARY_META.total.label).toBe("Total bookings");

    expect(STUDENT_SUMMARY_ORDER).toEqual([
      "scheduled",
      "completed",
      "cancelled",
      "no_show",
      "total",
    ]);
    expect(ADMIN_SUMMARY_ORDER).toEqual([
      "total",
      "scheduled",
      "completed",
      "cancelled",
      "no_show",
    ]);
  });
});
