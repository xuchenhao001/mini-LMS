import { describe, expect, it } from "vitest";

import {
  buildAiFeedback,
  buildFallbackFeedback,
  cleanModelText,
  MAX_CLARIFYING_QUESTIONS,
  MAX_SUGGESTIONS,
  parseModelFeedback,
  truncateAtWord,
} from "@/lib/assistant/feedback";
import type { ChecklistItem, Citation } from "@/lib/assistant/types";
import { MAX_REASON_LENGTH } from "@/lib/consultations/validation";

const VALID = {
  summary: "You need help with chain rule questions before your Methods SAC [1].",
  suggestions: [
    "Name the specific topics you find hardest.",
    "Bring two or three questions you got wrong.",
  ],
  clarifyingQuestions: ["Which part of the chain rule is unclear?"],
  draftReason:
    "I need help with chain rule and quotient rule questions in Maths Methods 1/2 before my SAC.",
};

const CHECKLIST: ChecklistItem[] = [
  { id: "subject", status: "good", label: "Names a subject or course" },
];
const CITATIONS: Citation[] = [
  {
    number: 1,
    slug: "vce-mathematical-methods",
    title: "VCE Mathematical Methods",
    url: "https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/mathematical-methods/vce-mathematical-methods",
    source: "VCAA",
    topic: "VCE Mathematics",
    lastReviewedAt: "2026-12-19",
  },
];

describe("cleanModelText", () => {
  it("removes Markdown emphasis, Markdown links and bare URLs", () => {
    expect(
      cleanModelText(
        "**Focus** on [the study design](https://www.vcaa.vic.edu.au/x) and `calculus` — see https://evil.example/y now.",
      ),
    ).toBe("Focus on the study design and calculus — see now.");
  });
});

describe("truncateAtWord", () => {
  it("returns text unchanged when it fits and cuts on a word boundary", () => {
    expect(truncateAtWord("short text", 50)).toBe("short text");
    expect(truncateAtWord("one two three four five", 14)).toBe("one two three");
    expect(truncateAtWord("one two three four five", 15)).toBe("one two three");
  });

  it("never exceeds the limit", () => {
    const long = "word ".repeat(100).trim();
    for (const limit of [10, 11, 50, 1000]) {
      expect(truncateAtWord(long, limit).length).toBeLessThanOrEqual(limit);
    }
  });
});

describe("parseModelFeedback", () => {
  it("parses a plain JSON object", () => {
    expect(parseModelFeedback(JSON.stringify(VALID))).toEqual(VALID);
  });

  it("parses JSON wrapped in a code fence or surrounded by prose", () => {
    const wrapped = `Here is the feedback:\n\`\`\`json\n${JSON.stringify(VALID)}\n\`\`\`\nHope that helps }`;
    expect(parseModelFeedback(wrapped)).toEqual(VALID);
  });

  it("handles braces inside JSON strings", () => {
    const withBraces = {
      ...VALID,
      summary: "Use {braces} carefully when solving set notation problems.",
    };
    expect(parseModelFeedback(JSON.stringify(withBraces))?.summary).toBe(
      "Use {braces} carefully when solving set notation problems.",
    );
  });

  it("returns null for invalid JSON, missing fields or an empty summary", () => {
    expect(parseModelFeedback("not json")).toBeNull();
    expect(parseModelFeedback("")).toBeNull();
    expect(parseModelFeedback('{"summary":"x"}')).toBeNull();
    expect(
      parseModelFeedback(
        JSON.stringify({ ...VALID, summary: "   " }),
      ),
    ).toBeNull();
  });

  it("cleans text, strips links and caps list lengths", () => {
    const parsed = parseModelFeedback(
      JSON.stringify({
        summary:
          "  **Maths Methods** help [1] — see [VCAA](https://www.vcaa.vic.edu.au/) or https://evil.example/x.  ",
        suggestions: [
          "1. Name the topic",
          "- Mention what you've tried",
          "• Bring your SAC paper",
          "Ask about timing",
          "Fifth suggestion is dropped",
        ],
        clarifyingQuestions: ["Which topic?", "Which text?", "What have you tried?", "Fourth is dropped"],
        draftReason: "  I need help with **calculus** at https://evil.example/x for my SAC.  ",
      }),
    );

    expect(parsed).not.toBeNull();
    expect(parsed?.summary).toBe("Maths Methods help [1] — see VCAA or");
    expect(parsed?.suggestions).toHaveLength(MAX_SUGGESTIONS);
    expect(parsed?.suggestions[0]).toBe("Name the topic");
    expect(parsed?.clarifyingQuestions).toHaveLength(MAX_CLARIFYING_QUESTIONS);
    expect(parsed?.draftReason).toBe("I need help with calculus at for my SAC.");
  });

  it("drops empty list items and returns null draftReason when blank", () => {
    const parsed = parseModelFeedback(
      JSON.stringify({
        ...VALID,
        suggestions: ["", "   ", "-  "],
        clarifyingQuestions: [],
        draftReason: "  ",
      }),
    );
    expect(parsed?.suggestions).toEqual([]);
    expect(parsed?.clarifyingQuestions).toEqual([]);
    expect(parsed?.draftReason).toBeNull();
  });

  it("keeps paragraphs in the draft and bounds its length to the booking limit", () => {
    const longDraft = `${"I need help with calculus. ".repeat(60)}end`;
    const parsed = parseModelFeedback(
      JSON.stringify({
        ...VALID,
        draftReason: `First paragraph.\n\n\n\nSecond paragraph. ${longDraft}`,
      }),
    );

    expect(parsed?.draftReason?.startsWith("First paragraph.\n\nSecond paragraph.")).toBe(true);
    expect(parsed?.draftReason?.length).toBeLessThanOrEqual(MAX_REASON_LENGTH);
    expect(parsed?.draftReason?.includes("https://")).toBe(false);
  });
});

describe("feedback builders", () => {
  it("builds AI feedback with checklist and citations", () => {
    const model = parseModelFeedback(JSON.stringify(VALID));
    expect(model).not.toBeNull();
    const feedback = buildAiFeedback(model!, CHECKLIST, CITATIONS);
    expect(feedback).toEqual({
      mode: "ai",
      summary: VALID.summary,
      suggestions: VALID.suggestions,
      clarifyingQuestions: VALID.clarifyingQuestions,
      draftReason: VALID.draftReason,
      checklist: CHECKLIST,
      citations: CITATIONS,
    });
  });

  it("builds fallback feedback without AI fields", () => {
    expect(buildFallbackFeedback(CHECKLIST, CITATIONS)).toEqual({
      mode: "fallback",
      summary: null,
      suggestions: [],
      clarifyingQuestions: [],
      draftReason: null,
      checklist: CHECKLIST,
      citations: CITATIONS,
    });
  });
});
