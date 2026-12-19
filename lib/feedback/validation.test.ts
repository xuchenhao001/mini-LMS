import { describe, expect, it } from "vitest";

import {
  feedbackTriageActionSchema,
  saveFeedbackSchema,
} from "@/lib/feedback/validation";

describe("saveFeedbackSchema", () => {
  it("accepts each outcome with matching reasons and trims the comment", () => {
    const parsed = saveFeedbackSchema.parse({
      outcome: "not_solved",
      reasonCodes: ["ran_out_of_time", "explanation_didnt_click"],
      comment: "  Still stuck on the last topic.  ",
      followUpRequested: true,
    });

    expect(parsed).toEqual({
      outcome: "not_solved",
      reasonCodes: ["ran_out_of_time", "explanation_didnt_click"],
      comment: "Still stuck on the last topic.",
      followUpRequested: true,
    });
  });

  it("defaults optional reasons, comment and follow-up", () => {
    expect(saveFeedbackSchema.parse({ outcome: "solved" })).toEqual({
      outcome: "solved",
      reasonCodes: [],
      followUpRequested: false,
    });
  });

  it("rejects an outcome outside the three answers", () => {
    expect(saveFeedbackSchema.safeParse({ outcome: "five_stars" }).success).toBe(
      false,
    );
  });

  it("rejects reasons that belong to a different answer", () => {
    const result = saveFeedbackSchema.safeParse({
      outcome: "partly",
      reasonCodes: ["clear_explanation"],
      followUpRequested: false,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["reasonCodes"]);
    }
  });

  it("rejects more than four reasons, long comments and unknown fields", () => {
    expect(
      saveFeedbackSchema.safeParse({
        outcome: "not_solved",
        reasonCodes: [
          "wrong_issue",
          "explanation_didnt_click",
          "ran_out_of_time",
          "didnt_feel_heard",
          "technical_issue",
        ],
      }).success,
    ).toBe(false);
    expect(
      saveFeedbackSchema.safeParse({
        outcome: "solved",
        comment: "x".repeat(1001),
      }).success,
    ).toBe(false);
    expect(
      saveFeedbackSchema.safeParse({ outcome: "solved", studentId: "forged" })
        .success,
    ).toBe(false);
  });
});

describe("feedbackTriageActionSchema", () => {
  it("accepts follow-up transitions and internal notes", () => {
    expect(feedbackTriageActionSchema.parse({ action: "claim" })).toEqual({
      action: "claim",
    });
    expect(
      feedbackTriageActionSchema.parse({
        action: "resolve",
        resolutionCode: "rebooked",
        note: "Follow-up booked.",
      }),
    ).toMatchObject({ action: "resolve", resolutionCode: "rebooked" });
    expect(
      feedbackTriageActionSchema.parse({
        action: "add_note",
        body: "  Parent replied by email.  ",
      }),
    ).toEqual({ action: "add_note", body: "Parent replied by email." });
  });

  it("requires a resolution when resolving and a note or resolution when closing", () => {
    expect(
      feedbackTriageActionSchema.safeParse({ action: "resolve" }).success,
    ).toBe(false);
    expect(
      feedbackTriageActionSchema.safeParse({ action: "close" }).success,
    ).toBe(false);
    expect(
      feedbackTriageActionSchema.safeParse({ action: "close", note: "No reply" })
        .success,
    ).toBe(true);
  });

  it("requires meaningful reasons for flag, void and reveal", () => {
    for (const action of ["flag", "void", "reveal"] as const) {
      expect(
        feedbackTriageActionSchema.safeParse({ action, reason: "no" }).success,
      ).toBe(false);
      expect(
        feedbackTriageActionSchema.safeParse({ action, reason: "Enough detail" })
          .success,
      ).toBe(true);
    }
  });

  it("rejects unknown actions and empty notes", () => {
    expect(
      feedbackTriageActionSchema.safeParse({ action: "delete" }).success,
    ).toBe(false);
    expect(
      feedbackTriageActionSchema.safeParse({ action: "add_note", body: "   " })
        .success,
    ).toBe(false);
  });
});
