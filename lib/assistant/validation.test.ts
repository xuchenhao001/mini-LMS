import { describe, expect, it } from "vitest";

import {
  assistantBriefSchema,
  assistantFeedbackSchema,
} from "@/lib/assistant/validation";
import { MAX_REASON_LENGTH } from "@/lib/consultations/validation";

describe("assistantBriefSchema", () => {
  it("trims and accepts a valid brief", () => {
    const parsed = assistantBriefSchema.safeParse({
      brief: "  Maths Methods 1/2 calculus help  ",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.brief).toBe("Maths Methods 1/2 calculus help");
    }
  });

  it("rejects missing, empty and too-short briefs with a friendly message", () => {
    const missing = assistantBriefSchema.safeParse({});
    expect(missing.success).toBe(false);
    if (!missing.success) {
      expect(missing.error.issues[0]?.message).toBe(
        "Describe what you'd like help with first.",
      );
    }

    const wrongType = assistantBriefSchema.safeParse({ brief: 123 });
    expect(wrongType.success).toBe(false);
    if (!wrongType.success) {
      expect(wrongType.error.issues[0]?.message).toBe(
        "Describe what you'd like help with first.",
      );
    }

    for (const input of [{ brief: "" }, { brief: "   " }, { brief: "hi" }]) {
      const parsed = assistantBriefSchema.safeParse(input);
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe(
          "Add a few more words about what you need help with.",
        );
      }
    }
  });

  it("accepts the maximum length and rejects one character more", () => {
    expect(
      assistantBriefSchema.safeParse({ brief: "a".repeat(MAX_REASON_LENGTH) })
        .success,
    ).toBe(true);

    const tooLong = assistantBriefSchema.safeParse({
      brief: "a".repeat(MAX_REASON_LENGTH + 1),
    });
    expect(tooLong.success).toBe(false);
    if (!tooLong.success) {
      expect(tooLong.error.issues[0]?.message).toBe(
        `Keep your brief to ${MAX_REASON_LENGTH} characters or fewer.`,
      );
    }
  });

  it("rejects unknown fields", () => {
    const parsed = assistantBriefSchema.safeParse({
      brief: "Maths Methods calculus help",
      studentId: "11111111-1111-4111-8111-111111111111",
    });
    expect(parsed.success).toBe(false);
  });
});

describe("assistantFeedbackSchema", () => {
  it("accepts a rating, mode and citation slugs", () => {
    const parsed = assistantFeedbackSchema.safeParse({
      rating: "up",
      mode: "ai",
      citationSlugs: ["vce-mathematical-methods", "ucat-test-format"],
    });
    expect(parsed.success).toBe(true);
  });

  it("defaults citationSlugs to an empty array", () => {
    const parsed = assistantFeedbackSchema.safeParse({
      rating: "down",
      mode: "fallback",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.citationSlugs).toEqual([]);
  });

  it("rejects invalid ratings, modes, slugs and unknown fields", () => {
    expect(
      assistantFeedbackSchema.safeParse({
        rating: "meh",
        mode: "ai",
        citationSlugs: [],
      }).success,
    ).toBe(false);
    expect(
      assistantFeedbackSchema.safeParse({
        rating: "up",
        mode: "manual",
        citationSlugs: [],
      }).success,
    ).toBe(false);
    expect(
      assistantFeedbackSchema.safeParse({
        rating: "up",
        mode: "ai",
        citationSlugs: ["Not A Slug"],
      }).success,
    ).toBe(false);
    expect(
      assistantFeedbackSchema.safeParse({
        rating: "up",
        mode: "ai",
        citationSlugs: Array.from({ length: 11 }, (_, index) => `doc-${index}`),
      }).success,
    ).toBe(false);
    expect(
      assistantFeedbackSchema.safeParse({
        rating: "up",
        mode: "ai",
        citationSlugs: [],
        userId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(false);
  });
});
