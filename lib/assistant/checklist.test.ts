import { describe, expect, it } from "vitest";

import { buildChecklist } from "@/lib/assistant/checklist";

function byId(
  items: ReturnType<typeof buildChecklist>,
): Record<string, "good" | "improve"> {
  return Object.fromEntries(items.map((item) => [item.id, item.status]));
}

describe("buildChecklist", () => {
  it("marks every item good for a specific, well-contextualised brief", () => {
    const items = buildChecklist(
      "VCE Maths Methods 1/2 — I'm stuck on chain rule and integration questions from my SAC practice. I tried the textbook exercises and keep getting the quotient rule wrong. I want to work through a few examples so I can prepare for my SAC.",
    );

    expect(byId(items)).toEqual({
      subject: "good",
      topic: "good",
      goal: "good",
      context: "good",
    });
    expect(items.every((item) => item.hint === undefined)).toBe(true);
  });

  it("asks for context when the brief names the subject, topic and goal", () => {
    const items = buildChecklist(
      "Maths Methods 1/2 — calculus and SAC preparation.",
    );

    expect(byId(items)).toEqual({
      subject: "good",
      topic: "good",
      goal: "good",
      context: "improve",
    });
    const context = items.find((item) => item.id === "context");
    expect(context?.label).toMatch(/what you've tried/i);
    expect(context?.hint).toBeTruthy();
  });

  it("returns actionable hints for a vague brief", () => {
    const items = buildChecklist("help pls");

    expect(byId(items)).toEqual({
      subject: "improve",
      topic: "improve",
      goal: "good",
      context: "improve",
    });
    for (const item of items.filter((entry) => entry.status === "improve")) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.hint?.length).toBeGreaterThan(0);
    }
  });

  it("treats an empty brief as needing every detail", () => {
    const items = buildChecklist("   ");

    expect(items).toHaveLength(4);
    expect(items.every((item) => item.status === "improve")).toBe(true);
  });

  it("recognises UCAT, English and psychology vocabulary", () => {
    expect(
      byId(
        buildChecklist(
          "UCAT Decision Making — I keep running out of time on probability questions and want a pacing strategy.",
        ),
      ),
    ).toMatchObject({ subject: "good", topic: "good", goal: "good" });

    expect(
      byId(
        buildChecklist(
          "VCE English text response essay on my set text — can you check my introduction and give feedback on my thesis?",
        ),
      ),
    ).toMatchObject({ subject: "good", topic: "good", goal: "good" });

    expect(
      byId(
        buildChecklist(
          "Psychology Unit 3 — I don't understand classical conditioning and want to prepare for my SAC.",
        ),
      ),
    ).toMatchObject({ subject: "good", topic: "good", goal: "good" });
  });

  it("uses the question mark or length as a specificity signal", () => {
    expect(
      byId(
        buildChecklist(
          "UCAT Decision Making — I keep running out of time on Decision Making questions because I've been using the official question bank without a timing plan.",
        ),
      ).context,
    ).toBe("good");

    expect(
      byId(
        buildChecklist("How do I find the derivative of a quotient?"),
      ).topic,
    ).toBe("good");
    expect(
      byId(
        buildChecklist(
          "I have a problem from class that I could not finish after trying it twice at home.",
        ),
      ).topic,
    ).toBe("good");
  });
});
