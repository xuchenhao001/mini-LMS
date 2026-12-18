import { describe, expect, it } from "vitest";

import { createSummaryExtractor } from "@/lib/assistant/summary-stream";

function feedInChunks(chunks: string[]): string {
  const extractor = createSummaryExtractor();
  return chunks.map((chunk) => extractor.push(chunk)).join("");
}

describe("createSummaryExtractor", () => {
  it("streams the summary value as it arrives and stops at the closing quote", () => {
    const extractor = createSummaryExtractor();

    expect(extractor.push('{"sum')).toBe("");
    expect(extractor.push('mary":"You need help with')).toBe(
      "You need help with",
    );
    expect(extractor.push(" calculus [1].")).toBe(" calculus [1].");
    expect(extractor.push('","draftReason":"ignored"}')).toBe("");
    expect(extractor.push("more ignored text")).toBe("");
  });

  it("finds the summary even when the model emits other fields first or uses a fence", () => {
    const raw = JSON.stringify({
      draftReason: "A draft",
      suggestions: ['Mention the "summary": "fake" inside a string'],
      summary: "Real summary [2].",
      clarifyingQuestions: [],
    });

    const chunks = [
      "```json\n",
      ...raw.match(/.{1,7}/g) ?? [],
      "\n```",
    ];
    expect(feedInChunks(chunks)).toBe("Real summary [2].");
  });

  it("decodes JSON escapes across chunk boundaries", () => {
    const raw = JSON.stringify({
      summary: 'Line one\nHe said "hello" \\ done \u00e9 \u0041',
    });
    const quoteIndex = raw.indexOf('"summary":"') + '"summary":"'.length;

    // Split inside the key, inside \n, inside \" and inside a \uXXXX escape.
    const chunks = [
      raw.slice(0, 4),
      raw.slice(4, quoteIndex + 1),
      raw.slice(quoteIndex + 1, quoteIndex + 9),
      raw.slice(quoteIndex + 9, raw.length - 6),
      raw.slice(raw.length - 6),
    ];

    expect(feedInChunks(chunks)).toBe(
      'Line one\nHe said "hello" \\ done é A',
    );
  });

  it("decodes every JSON escape kind", () => {
    const raw = JSON.stringify({
      summary: 'Tab\tSlash\/Back\\ Quote" Backspace\b Form\f Return\r End',
    });
    expect(feedInChunks([raw])).toBe(
      'Tab\tSlash/Back\\ Quote" Backspace\b Form\f Return\r End',
    );
  });

  it("handles surrogate-pair unicode escapes", () => {
    const raw = '{"summary":"Mood \\uD83D\\uDE00 done"}';
    expect(feedInChunks([raw.slice(0, 22), raw.slice(22, 26), raw.slice(26)])).toBe(
      "Mood 😀 done",
    );
  });

  it("returns nothing when the summary key never appears", () => {
    const extractor = createSummaryExtractor();
    expect(extractor.push('{"draftReason":"only a draft"}')).toBe("");
  });

  it("emits each decoded character exactly once regardless of chunking", () => {
    const raw = JSON.stringify({
      summary: "Methods 1/2 calculus — bring your SAC questions [1].",
    });

    const single = feedInChunks([raw]);
    const charByChar = feedInChunks(raw.split(""));
    const oddChunks = feedInChunks([
      raw.slice(0, 19),
      raw.slice(19, 20),
      raw.slice(20, 41),
      raw.slice(41),
    ]);

    expect(single).toBe("Methods 1/2 calculus — bring your SAC questions [1].");
    expect(charByChar).toBe(single);
    expect(oddChunks).toBe(single);
  });

  it("stops quietly on a malformed escape instead of emitting bad text", () => {
    const extractor = createSummaryExtractor();
    expect(extractor.push('{"summary":"ok ')).toBe("ok ");
    expect(extractor.push('\\q bad"}')).toBe("");
    expect(extractor.push('more"}')).toBe("");
  });
});
