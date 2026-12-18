import { afterEach, describe, expect, it, vi } from "vitest";

import {
  streamBriefFeedback,
  submitAssistantFeedbackRequest,
} from "@/lib/assistant/client";
import type {
  BriefFeedback,
  ChecklistItem,
  Citation,
} from "@/lib/assistant/types";

const CITATION: Citation = {
  number: 1,
  slug: "vce-mathematical-methods",
  title: "VCE Mathematical Methods",
  url: "https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/mathematical-methods/vce-mathematical-methods",
  source: "VCAA",
  topic: "VCE Mathematics",
  lastReviewedAt: "2026-12-19",
};

const CHECKLIST: ChecklistItem[] = [
  { id: "subject", status: "good", label: "Names a subject or course" },
];

const RESULT: BriefFeedback = {
  mode: "ai",
  summary: "You need help with calculus [1].",
  suggestions: ["Name the specific topic."],
  clarifyingQuestions: ["Which topic is hardest?"],
  draftReason: "I need help with calculus questions before my SAC.",
  checklist: CHECKLIST,
  citations: [CITATION],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function streamResponse(pieces: string[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const piece of pieces) controller.enqueue(encoder.encode(piece));
        controller.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "application/x-ndjson" } },
  );
}

function ndjson(events: unknown[]): string {
  return events.map((event) => JSON.stringify(event)).join("\n") + "\n";
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("streamBriefFeedback", () => {
  it("parses NDJSON events split across chunks and forwards context and deltas", async () => {
    const payload = ndjson([
      { type: "context", citations: [CITATION], checklist: CHECKLIST },
      { type: "delta", text: "You need help with " },
      { type: "delta", text: "calculus [1]." },
      { type: "result", result: RESULT },
    ]);
    // Split in the middle of JSON lines to exercise buffering.
    const pieces = [
      payload.slice(0, 17),
      payload.slice(17, 140),
      payload.slice(140, 231),
      payload.slice(231),
    ];
    const fetchMock = vi.fn(async () => streamResponse(pieces));
    vi.stubGlobal("fetch", fetchMock);

    const contexts: { citations: Citation[]; checklist: ChecklistItem[] }[] = [];
    const deltas: string[] = [];

    const outcome = await streamBriefFeedback("Maths Methods calculus", {
      onContext: (citations, checklist) =>
        contexts.push({ citations, checklist }),
      onDelta: (text) => deltas.push(text),
    });

    expect(outcome).toEqual({ ok: true, result: RESULT });
    expect(contexts).toEqual([
      { citations: [CITATION], checklist: CHECKLIST },
    ]);
    expect(deltas.join("")).toBe("You need help with calculus [1].");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assistant/brief",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief: "Maths Methods calculus" }),
      }),
    );
  });

  it("handles a final line without a trailing newline and ignores malformed lines", async () => {
    const body = `not json\n${JSON.stringify({ type: "delta", text: "Hi " })}\n${JSON.stringify({ type: "result", result: RESULT })}`;
    vi.stubGlobal("fetch", vi.fn(async () => streamResponse([body])));

    const deltas: string[] = [];
    const outcome = await streamBriefFeedback("calculus help", {
      onDelta: (text) => deltas.push(text),
    });

    expect(outcome).toEqual({ ok: true, result: RESULT });
    expect(deltas).toEqual(["Hi "]);
  });

  it("surfaces the JSON error envelope and field error for non-OK responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            {
              error: {
                code: "validation_error",
                message: "Check the highlighted fields.",
                fieldErrors: {
                  brief: ["Add a few more words about what you need help with."],
                },
              },
            },
            422,
          ),
        )
        .mockResolvedValueOnce(
          jsonResponse(
            {
              error: {
                code: "rate_limited",
                message: "Too many requests. Wait a few minutes and try again.",
              },
            },
            429,
          ),
        ),
    );

    const validation = await streamBriefFeedback("hi", {});
    expect(validation).toEqual({
      ok: false,
      message: "Add a few more words about what you need help with.",
      code: "validation_error",
      fieldError: "Add a few more words about what you need help with.",
    });

    const limited = await streamBriefFeedback("Maths Methods calculus", {});
    expect(limited).toEqual({
      ok: false,
      message: "Too many requests. Wait a few minutes and try again.",
      code: "rate_limited",
    });
  });

  it("reports network errors, aborted requests and empty streams clearly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("fail")));
    expect(await streamBriefFeedback("calculus help", {})).toEqual({
      ok: false,
      message: "Could not reach the server. Check your connection and try again.",
    });

    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValueOnce(
          Object.assign(new Error("aborted"), { name: "AbortError" }),
        ),
    );
    const aborted = await streamBriefFeedback(
      "calculus help",
      {},
      controller.signal,
    );
    expect(aborted).toMatchObject({ ok: false, aborted: true });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => streamResponse([ndjson([{ type: "delta", text: "Hi" }])])),
    );
    expect(await streamBriefFeedback("calculus help", {})).toEqual({
      ok: false,
      message: "The assistant stopped before finishing. Try again.",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            new ReadableStream({
              start(controller) {
                controller.error(new TypeError("socket closed"));
              },
            }),
            { status: 200 },
          ),
      ),
    );
    expect(await streamBriefFeedback("calculus help", {})).toEqual({
      ok: false,
      message: "The connection dropped while checking your brief. Try again.",
    });
  });
});

describe("submitAssistantFeedbackRequest", () => {
  it("posts the rating, mode and citation slugs", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ data: { id: "f1" } }, 201));
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await submitAssistantFeedbackRequest({
      rating: "up",
      mode: "ai",
      citationSlugs: ["vce-mathematical-methods"],
    });

    expect(outcome).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/assistant/feedback",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: "up",
          mode: "ai",
          citationSlugs: ["vce-mathematical-methods"],
        }),
      }),
    );
  });

  it("returns the API message or a friendly message on failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            {
              error: {
                code: "rate_limited",
                message: "Too many requests. Wait a few minutes and try again.",
              },
            },
            429,
          ),
        )
        .mockRejectedValueOnce(new TypeError("offline")),
    );

    expect(
      await submitAssistantFeedbackRequest({
        rating: "down",
        mode: "fallback",
        citationSlugs: [],
      }),
    ).toEqual({
      ok: false,
      message: "Too many requests. Wait a few minutes and try again.",
    });

    expect(
      await submitAssistantFeedbackRequest({
        rating: "down",
        mode: "fallback",
        citationSlugs: [],
      }),
    ).toEqual({
      ok: false,
      message: "Could not reach the server. Check your connection and try again.",
    });
  });
});
