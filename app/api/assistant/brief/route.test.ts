import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST, maxDuration } from "@/app/api/assistant/brief/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import {
  AssistantProviderError,
  isAssistantConfigured,
  streamAssistantCompletion,
} from "@/lib/assistant/openrouter";
import type { RetrievedChunkRow } from "@/lib/assistant/sources";
import type { AssistantStreamEvent, BriefFeedback } from "@/lib/assistant/types";
import { makeAuthResult } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

vi.mock("@/lib/assistant/openrouter", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/assistant/openrouter")>();
  return {
    ...actual,
    isAssistantConfigured: vi.fn(),
    streamAssistantCompletion: vi.fn(),
  };
});

const mockedRequireApiContext = vi.mocked(requireApiContext);
const mockedIsAssistantConfigured = vi.mocked(isAssistantConfigured);
const mockedStream = vi.mocked(streamAssistantCompletion);

const URL = "http://localhost:3000/api/assistant/brief";
const BRIEF =
  "VCE Maths Methods 1/2 — calculus and SAC preparation.";

const METHODS_URL =
  "https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/mathematical-methods/vce-mathematical-methods";

function knowledgeRow(
  overrides: Partial<RetrievedChunkRow> = {},
): RetrievedChunkRow {
  return {
    chunk_id: "chunk-methods-0",
    doc_id: "doc-methods",
    slug: "vce-mathematical-methods",
    title: "VCE Mathematical Methods",
    url: METHODS_URL,
    source: "VCAA",
    topic: "VCE Mathematics",
    last_reviewed: "2026-12-19",
    content:
      "VCE Mathematical Methods Units 1 and 2 cover functions, algebra, calculus, probability and statistics.",
    rank: 1.5,
    ...overrides,
  };
}

type DbOptions = {
  rows?: RetrievedChunkRow[];
  searchError?: { message: string };
  allow?: boolean;
};

function makeDb(options: DbOptions = {}) {
  const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
  const rpc = vi.fn(
    async (fn: string, args: Record<string, unknown> = {}) => {
      rpcCalls.push({ fn, args });
      if (fn === "consume_rate_limit") {
        return { data: options.allow ?? true, error: null };
      }
      if (fn === "search_knowledge_chunks") {
        return options.searchError
          ? { data: null, error: options.searchError }
          : { data: options.rows ?? [knowledgeRow()], error: null };
      }
      return { data: null, error: { message: `unexpected rpc ${fn}` } };
    },
  );
  return { client: { rpc }, rpc, rpcCalls };
}

function authenticate(db: ReturnType<typeof makeDb> = makeDb()) {
  mockedRequireApiContext.mockResolvedValue(
    makeAuthResult({ supabase: db.client }),
  );
  return db;
}

function mockUnauthenticated() {
  mockedRequireApiContext.mockResolvedValue({
    context: null,
    response: jsonError("unauthenticated", "Sign in to continue.", 401),
  });
}

function postRequest(
  body: unknown,
  options: { raw?: string; headers?: Record<string, string> } = {},
): Request {
  return new Request(URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...options.headers },
    body: options.raw ?? JSON.stringify(body),
  });
}

async function readEvents(response: Response): Promise<AssistantStreamEvent[]> {
  const text = await response.text();
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as AssistantStreamEvent);
}

function results(events: AssistantStreamEvent[]): BriefFeedback[] {
  return events
    .filter(
      (event): event is Extract<AssistantStreamEvent, { type: "result" }> =>
        event.type === "result",
    )
    .map((event) => event.result);
}

function deltas(events: AssistantStreamEvent[]): string[] {
  return events
    .filter(
      (event): event is Extract<AssistantStreamEvent, { type: "delta" }> =>
        event.type === "delta",
    )
    .map((event) => event.text);
}

const MODEL = {
  summary: "You need help with chain rule and SAC questions in Methods 1/2 [1].",
  suggestions: [
    "Name the calculus topic that is hardest.",
    "Bring two SAC questions you got wrong.",
  ],
  clarifyingQuestions: ["Which calculus question type is unclear?"],
  draftReason:
    "I need help with chain rule questions in Maths Methods 1/2 before my SAC.",
};

function mockSuccessfulModel(model = MODEL) {
  mockedStream.mockImplementation(async ({ onDelta }) => {
    const raw = JSON.stringify(model);
    const cut = raw.indexOf("chain rule") + 4;
    onDelta?.(raw.slice(0, cut));
    onDelta?.(raw.slice(cut));
    return raw;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockedIsAssistantConfigured.mockReturnValue(true);
  mockedStream.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/assistant/brief — guards", () => {
  it("exports a bounded execution duration for the streaming route", () => {
    expect(maxDuration).toBe(30);
  });

  it("returns 401 for unauthenticated requests without calling the database or model", async () => {
    mockUnauthenticated();

    const response = await POST(postRequest({ brief: BRIEF }));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: "unauthenticated", message: "Sign in to continue." },
    });
    expect(mockedStream).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests before rate limiting or retrieval", async () => {
    const db = authenticate();

    const response = await POST(
      postRequest(
        { brief: BRIEF },
        { headers: { Origin: "https://evil.example" } },
      ),
    );

    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("forbidden");
    expect(db.rpcCalls).toEqual([]);
  });

  it("returns 429 when the assistant_brief quota is exhausted and does not retrieve", async () => {
    const db = authenticate(makeDb({ allow: false }));

    const response = await POST(
      postRequest({ brief: BRIEF }, { headers: { Origin: URL } }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("300");
    expect((await response.json()).error.code).toBe("rate_limited");
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "assistant_brief" } },
    ]);
    expect(mockedStream).not.toHaveBeenCalled();
  });

  it("enforces JSON content type, body size, JSON syntax and the strict brief schema", async () => {
    const db = authenticate();

    const wrongType = await POST(
      new Request(URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: BRIEF,
      }),
    );
    expect(wrongType.status).toBe(415);

    const malformed = await POST(postRequest({}, { raw: "{not json" }));
    expect(malformed.status).toBe(400);

    const tooLarge = await POST(
      postRequest({ brief: "a".repeat(17_000) }),
    );
    expect(tooLarge.status).toBe(413);

    const tooShort = await POST(postRequest({ brief: "hi" }));
    expect(tooShort.status).toBe(422);
    expect(await tooShort.json()).toMatchObject({
      error: {
        code: "validation_error",
        fieldErrors: {
          brief: ["Add a few more words about what you need help with."],
        },
      },
    });

    const unknownField = await POST(
      postRequest({ brief: BRIEF, studentId: "someone-else" }),
    );
    expect(unknownField.status).toBe(422);

    // Only the rate-limit RPC ran; invalid requests never reach retrieval.
    expect(db.rpcCalls.filter((call) => call.fn !== "consume_rate_limit")).toEqual(
      [],
    );
    expect(mockedStream).not.toHaveBeenCalled();
  });
});

describe("POST /api/assistant/brief — streaming result", () => {
  it("streams context, summary deltas and the validated AI result", async () => {
    const db = authenticate();
    mockSuccessfulModel();

    const response = await POST(
      postRequest(
        { brief: `  ${BRIEF}  ` },
        { headers: { Origin: URL } },
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "application/x-ndjson; charset=utf-8",
    );
    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );
    expect(response.headers.get("vary")).toBe("Cookie");
    expect(response.headers.get("x-accel-buffering")).toBe("no");

    const events = await readEvents(response);

    expect(events[0]).toMatchObject({
      type: "context",
      citations: [
        {
          number: 1,
          slug: "vce-mathematical-methods",
          title: "VCE Mathematical Methods",
          url: METHODS_URL,
          source: "VCAA",
          topic: "VCE Mathematics",
          lastReviewedAt: "2026-12-19",
        },
      ],
    });
    expect(events[0].type === "context" && events[0].checklist).toHaveLength(4);

    expect(deltas(events).join("")).toBe(MODEL.summary);

    const feedback = results(events);
    expect(feedback).toHaveLength(1);
    expect(feedback[0]).toMatchObject({
      mode: "ai",
      summary: MODEL.summary,
      suggestions: MODEL.suggestions,
      clarifyingQuestions: MODEL.clarifyingQuestions,
      draftReason: MODEL.draftReason,
    });
    expect(feedback[0].citations).toHaveLength(1);
    expect(feedback[0].checklist.map((item) => item.id)).toEqual([
      "subject",
      "topic",
      "goal",
      "context",
    ]);
    expect(events[events.length - 1].type).toBe("result");

    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "assistant_brief" } },
      {
        fn: "search_knowledge_chunks",
        args: { p_query: BRIEF, p_limit: 12 },
      },
    ]);

    expect(mockedStream).toHaveBeenCalledTimes(1);
    const call = mockedStream.mock.calls[0][0];
    expect(call.systemPrompt).toMatch(/pre-booking brief assistant/i);
    expect(call.userPrompt).toContain(BRIEF);
    expect(call.userPrompt).toContain("[1] VCE Mathematical Methods — VCAA");
    expect(call.userPrompt).toContain(METHODS_URL);
    expect(call.signal).toBeInstanceOf(AbortSignal);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("falls back to the deterministic checklist and official sources when no API key is configured", async () => {
    authenticate();
    mockedIsAssistantConfigured.mockReturnValue(false);

    const response = await POST(postRequest({ brief: BRIEF }));
    const events = await readEvents(response);

    expect(events.map((event) => event.type)).toEqual(["context", "result"]);
    const feedback = results(events)[0];
    expect(feedback).toMatchObject({
      mode: "fallback",
      summary: null,
      suggestions: [],
      clarifyingQuestions: [],
      draftReason: null,
    });
    expect(feedback.citations).toHaveLength(1);
    expect(feedback.checklist).toHaveLength(4);
    expect(mockedStream).not.toHaveBeenCalled();
  });

  it("falls back when the provider fails or times out", async () => {
    authenticate();
    mockedStream.mockRejectedValue(
      new AssistantProviderError("http_error", 429),
    );

    const response = await POST(postRequest({ brief: BRIEF }));
    const events = await readEvents(response);

    expect(deltas(events)).toEqual([]);
    expect(results(events)).toEqual([
      expect.objectContaining({ mode: "fallback", summary: null }),
    ]);
    expect(console.error).toHaveBeenCalledWith(
      "Assistant brief generation failed:",
      "Assistant provider error (http_error, status 429)",
    );
  });

  it("falls back when the model returns output that is not valid feedback JSON", async () => {
    authenticate();
    mockedStream.mockResolvedValue("Sorry, I cannot help with that.");

    const response = await POST(postRequest({ brief: BRIEF }));
    const events = await readEvents(response);

    expect(results(events)[0]).toMatchObject({ mode: "fallback" });
    expect(console.error).toHaveBeenCalledWith(
      "Assistant brief generation failed: invalid_output",
    );
  });

  it("closes the stream without a result when the client disconnects and aborts the provider call", async () => {
    authenticate();
    let providerSignal: AbortSignal | undefined;
    mockedStream.mockImplementation(({ signal }) => {
      providerSignal = signal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener(
          "abort",
          () => reject(new AssistantProviderError("aborted")),
          { once: true },
        );
      });
    });

    const controller = new AbortController();
    const request = new Request(URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brief: BRIEF }),
      signal: controller.signal,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);
    const bodyPromise = response.text();
    expect(providerSignal).toBeDefined();

    controller.abort();
    const events = await bodyPromise.then((text) =>
      text
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as AssistantStreamEvent),
    );

    expect(providerSignal?.aborted).toBe(true);
    expect(events.map((event) => event.type)).toEqual(["context"]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("emits fallback after partial summary deltas when the provider fails mid-stream", async () => {
    authenticate();
    mockedStream.mockImplementation(async ({ onDelta }) => {
      onDelta?.('{"summary":"You need help with chain');
      onDelta?.(' rule questions","draftReason":"draft');
      throw new AssistantProviderError("network_error");
    });

    const response = await POST(postRequest({ brief: BRIEF }));
    const events = await readEvents(response);

    expect(events.map((event) => event.type)).toEqual([
      "context",
      "delta",
      "delta",
      "result",
    ]);
    expect(deltas(events).join("")).toBe(
      "You need help with chain rule questions",
    );
    expect(results(events)[0]).toMatchObject({
      mode: "fallback",
      summary: null,
      draftReason: null,
    });
    expect(console.error).toHaveBeenCalledWith(
      "Assistant brief generation failed:",
      "Assistant provider error (network_error)",
    );
  });

  it("still answers (without citations) when the knowledge search fails", async () => {
    authenticate(makeDb({ searchError: { message: "function does not exist" } }));
    mockSuccessfulModel({
      ...MODEL,
      summary: "You want to prepare for a Maths Methods SAC.",
    });

    const response = await POST(postRequest({ brief: BRIEF }));
    const events = await readEvents(response);

    expect(console.error).toHaveBeenCalledWith(
      "Assistant knowledge search failed:",
      "function does not exist",
    );
    const context = events[0];
    expect(context.type === "context" && context.citations).toEqual([]);
    const feedback = results(events)[0];
    expect(feedback.mode).toBe("ai");
    expect(feedback.citations).toEqual([]);
    expect(mockedStream.mock.calls[0][0].userPrompt).toContain(
      "none matched this brief",
    );
  });

  it("only exposes citations whose URLs pass the official-host allowlist", async () => {
    authenticate(
      makeDb({
        rows: [
          knowledgeRow(),
          knowledgeRow({
            chunk_id: "chunk-fake",
            doc_id: "doc-fake",
            slug: "fake-doc",
            title: "Fake doc",
            url: "https://evil.example/methods",
          }),
        ],
      }),
    );
    mockedIsAssistantConfigured.mockReturnValue(false);

    const response = await POST(postRequest({ brief: BRIEF }));
    const events = await readEvents(response);

    const feedback = results(events)[0];
    expect(feedback.citations.map((citation) => citation.slug)).toEqual([
      "vce-mathematical-methods",
    ]);
    expect(feedback.citations[0].number).toBe(1);
  });
});
