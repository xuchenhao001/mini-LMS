import { describe, expect, it } from "vitest";

import {
  DEFAULT_FEEDBACK_DAYS,
  FEEDBACK_OUTCOMES,
  FEEDBACK_REASON_GROUPS,
  FEEDBACK_VIEWS,
  FOLLOW_UP_STATUS_STYLES,
  feedbackOutcomeTone,
  feedbackPeriodLabel,
  feedbackReasonLabel,
  feedbackReasonsForOutcome,
  formatFeedbackPercent,
  parseFeedbackDays,
  parseFeedbackView,
} from "@/lib/feedback/taxonomy";

describe("feedback taxonomy helpers", () => {
  it("accepts only configured periods and falls back to the default", () => {
    expect(parseFeedbackDays("30")).toBe(30);
    expect(parseFeedbackDays(["90"])).toBe(90);
    expect(parseFeedbackDays("365")).toBe(365);
    for (const invalid of [undefined, "", "abc", "60", "30.5", "-30", "0"]) {
      expect(parseFeedbackDays(invalid as string | undefined)).toBe(
        DEFAULT_FEEDBACK_DAYS,
      );
    }
    expect(feedbackPeriodLabel(365)).toBe("Last 12 months");
    expect(feedbackPeriodLabel(45)).toBe("Last 45 days");
  });

  it("parses feedback views from strings and arrays with a caller fallback", () => {
    for (const view of FEEDBACK_VIEWS) {
      expect(parseFeedbackView(view)).toBe(view);
      expect(parseFeedbackView([view])).toBe(view);
    }
    expect(parseFeedbackView("unknown")).toBe("help_requested");
    expect(parseFeedbackView(undefined, "all")).toBe("all");
    expect(parseFeedbackView(["flagged", "all"])).toBe("flagged");
  });

  it("keeps every feedback reason scoped to its own outcome", () => {
    for (const outcome of FEEDBACK_OUTCOMES) {
      const reasons = feedbackReasonsForOutcome(outcome);
      expect(reasons.length).toBeGreaterThanOrEqual(3);
      const allowed = new Set(reasons.map((reason) => reason.code));
      for (const other of FEEDBACK_OUTCOMES) {
        if (other === outcome) continue;
        const outside = feedbackReasonsForOutcome(other).filter((reason) =>
          allowed.has(reason.code),
        );
        expect(outside, `${other} overlaps ${outcome}`).toEqual([]);
      }
    }
    expect(Object.keys(FEEDBACK_REASON_GROUPS)).toEqual([...FEEDBACK_OUTCOMES]);
  });

  it("formats known reasons and degrades unknown codes to readable words", () => {
    expect(feedbackReasonLabel("clear_explanation")).toBe("Clear explanation");
    expect(feedbackReasonLabel("ran_out_of_time")).toBe("Ran out of time");
    expect(feedbackReasonLabel("new_reason_code")).toBe("new reason code");
    expect(feedbackReasonLabel("")).toBe("");
  });

  it("formats percentages without trailing .0 or bogus values", () => {
    expect(formatFeedbackPercent(null)).toBe("—");
    expect(formatFeedbackPercent(Number.NaN)).toBe("—");
    expect(formatFeedbackPercent(0)).toBe("0%");
    expect(formatFeedbackPercent(100)).toBe("100%");
    expect(formatFeedbackPercent(50)).toBe("50%");
    expect(formatFeedbackPercent(66.666)).toBe("66.7%");
    expect(formatFeedbackPercent(33.333)).toBe("33.3%");
    expect(formatFeedbackPercent(99.96)).toBe("100%");
  });

  it("keeps lime out of feedback outcome and follow-up status tones", () => {
    const outcomeTones = FEEDBACK_OUTCOMES.map(feedbackOutcomeTone);
    expect(new Set(outcomeTones).size).toBe(FEEDBACK_OUTCOMES.length);
    for (const tone of outcomeTones) {
      expect(tone).not.toContain("brand-lime");
    }
    expect(feedbackOutcomeTone("solved")).toContain("bg-brand-sky-soft");
    expect(feedbackOutcomeTone("not_solved")).toContain("text-status-cancelled");
    for (const tone of Object.values(FOLLOW_UP_STATUS_STYLES)) {
      expect(tone).not.toContain("brand-lime");
    }
  });
});
