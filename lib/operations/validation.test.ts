import { describe, expect, it } from "vitest";

import {
  adminCreateLeaveSchema,
  availabilityRulesSchema,
  peopleActionSchema,
  reassignConsultationSchema,
  requestLeaveSchema,
  reviewLeaveSchema,
  tutorConsultationActionSchema,
  updateSchedulingSettingsSchema,
} from "@/lib/operations/validation";

describe("operations validation schemas", () => {
  it("validates availability windows and rejects invalid times or ordering", () => {
    expect(
      availabilityRulesSchema.safeParse([
        { weekday: 1, start_local: "09:00", end_local: "12:00" },
        { weekday: 7, start_local: "13:30", end_local: "17:00" },
      ]).success,
    ).toBe(true);
    expect(
      availabilityRulesSchema.safeParse([{ weekday: 8, start_local: "09:00", end_local: "12:00" }]).success,
    ).toBe(false);
    expect(
      availabilityRulesSchema.safeParse([{ weekday: 1, start_local: "12:00", end_local: "09:00" }]).success,
    ).toBe(false);
    expect(
      availabilityRulesSchema.safeParse(Array.from({ length: 29 }, () => ({
        weekday: 1,
        start_local: "09:00",
        end_local: "10:00",
      }))).success,
    ).toBe(false);
  });

  it("validates leave requests and decisions", () => {
    const base = {
      startsAt: "2030-06-15T00:00:00.000Z",
      endsAt: "2030-06-16T00:00:00.000Z",
      kind: "planned" as const,
      note: "Family event",
    };
    expect(requestLeaveSchema.safeParse(base).success).toBe(true);
    expect(requestLeaveSchema.safeParse({ ...base, endsAt: base.startsAt }).success).toBe(false);
    expect(requestLeaveSchema.safeParse({ ...base, kind: "holiday" }).success).toBe(false);
    expect(requestLeaveSchema.safeParse({ ...base, startsAt: "not-a-date" }).success).toBe(false);
    expect(
      adminCreateLeaveSchema.safeParse({ ...base, tutorId: "55555555-5555-4555-8555-555555555555" }).success,
    ).toBe(true);
    expect(adminCreateLeaveSchema.safeParse({ ...base, tutorId: "bad" }).success).toBe(false);
    expect(reviewLeaveSchema.safeParse({ decision: "approved" }).success).toBe(true);
    expect(
      reviewLeaveSchema.safeParse({
        decision: "approved",
        note: "Approved with cover arranged.",
      }).success,
    ).toBe(true);
    expect(
      reviewLeaveSchema.safeParse({ decision: "declined", note: "Too short notice." })
        .success,
    ).toBe(true);
    expect(reviewLeaveSchema.safeParse({ decision: "declined" }).success).toBe(false);
    expect(
      reviewLeaveSchema.safeParse({ decision: "declined", note: "   " }).success,
    ).toBe(false);
    expect(
      reviewLeaveSchema.safeParse({ decision: "approved", note: "x".repeat(501) })
        .success,
    ).toBe(false);
    expect(reviewLeaveSchema.safeParse({ decision: "maybe" }).success).toBe(false);
  });

  it("validates tutor consultation actions as a discriminated union", () => {
    expect(tutorConsultationActionSchema.safeParse({ action: "outcome", status: "no_show" }).success).toBe(true);
    expect(tutorConsultationActionSchema.safeParse({ action: "outcome", status: "scheduled" }).success).toBe(false);
    expect(tutorConsultationActionSchema.safeParse({ action: "request_cover", note: "Clash" }).success).toBe(true);
    expect(tutorConsultationActionSchema.safeParse({ action: "add_note", body: "Worked on calculus" }).success).toBe(true);
    expect(tutorConsultationActionSchema.safeParse({ action: "add_note", body: "   " }).success).toBe(false);
  });

  it("validates reassignment and people actions", () => {
    const tutorId = "55555555-5555-4555-8555-555555555555";
    expect(reassignConsultationSchema.safeParse({ tutorId, reason: "Cover" }).success).toBe(true);
    expect(reassignConsultationSchema.safeParse({ tutorId: "nope" }).success).toBe(false);
    expect(peopleActionSchema.safeParse({ action: "grant_role", userId: tutorId, role: "coordinator" }).success).toBe(true);
    expect(peopleActionSchema.safeParse({ action: "set_tutor_active", userId: tutorId, active: false }).success).toBe(true);
    expect(peopleActionSchema.safeParse({ action: "set_display_name", userId: tutorId, displayName: " " }).success).toBe(false);
  });

  it("validates scheduling settings relationships", () => {
    const valid = {
      timeZone: "Australia/Melbourne",
      openTime: "08:00",
      closeTime: "20:00",
      openWeekdays: [1, 2, 3, 4, 5, 6],
      minNoticeMinutes: 60,
      maxHorizonDays: 180,
      defaultDurationMinutes: 60,
      minDurationMinutes: 30,
      maxDurationMinutes: 120,
      slotStepMinutes: 15,
    };
    expect(updateSchedulingSettingsSchema.safeParse(valid).success).toBe(true);
    expect(updateSchedulingSettingsSchema.safeParse({ ...valid, closeTime: "07:00" }).success).toBe(false);
    expect(updateSchedulingSettingsSchema.safeParse({ ...valid, openWeekdays: [] }).success).toBe(false);
    expect(
      updateSchedulingSettingsSchema.safeParse({ ...valid, defaultDurationMinutes: 240 }).success,
    ).toBe(false);
    expect(
      updateSchedulingSettingsSchema.safeParse({ ...valid, minDurationMinutes: 90, maxDurationMinutes: 60 }).success,
    ).toBe(false);
  });
});
