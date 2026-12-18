import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AssistantProviderError,
  DEFAULT_OPENROUTER_MODEL,
  getAssistantModelConfig,
  isAssistantConfigured,
  streamAssistantCompletion,
} from "@/lib/assistant/openrouter";
import { BRIEF_FEEDBACK_JSON_SCHEMA } from "@/lib/assistant/prompt";

function encodeStream(parts: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
}

function sseResponse(parts: string[]): Response {
  return new Response(encodeStream(parts), {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

function deltaLine(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
}

function mockFetch(handler: (url: RequestInfo | URL, init?: RequestInit) => Promise<Response> | Response) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function expectProviderError(
  promise: Promise<unknown>,
  kind: string,
  status?: number,
) {
  await expect(promise).rejects.toSatisfy((error: unknown) => {
    expect(error).toBeInstanceOf(AssistantProviderError);
    const providerError = error as AssistantProviderError;
    expect(providerError.kind).toBe(kind);
    if (status !== undefined) expect(providerError.status).toBe(status);
    return true;
  });
}

beforeEach(() => {
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  vi.stubEnv("OPENROUTER_MODEL", "");
  vi.stubEnv("OPENROUTER_BASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("OpenRouter configuration", () => {
  it("defaults to the requested free Nemotron model and reads env overrides", () => {
    expect(getAssistantModelConfig()).toEqual({
      apiKey: "test-key",
      model: DEFAULT_OPENROUTER_MODEL,
      baseUrl: "https://openrouter.ai/api/v1",
    });
    expect(DEFAULT_OPENROUTER_MODEL).toBe(
      "nvidia/nemotron-3.5-super-vl:free",
    );
    expect(isAssistantConfigured()).toBe(true);

    vi.stubEnv("OPENROUTER_MODEL", "vendor/other-model");
    vi.stubEnv("OPENROUTER_BASE_URL", "https://gateway.example/v1///");
    expect(getAssistantModelConfig()).toEqual({
      apiKey: "test-key",
      model: "vendor/other-model",
      baseUrl: "https://gateway.example/v1",
    });
  });

  it("reports unconfigured when no API key is set and refuses to call the network", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    expect(isAssistantConfigured()).toBe(false);
    const fetchMock = mockFetch(() => {
      throw new Error("should not be called");
    });

    await expectProviderError(
      streamAssistantCompletion({ systemPrompt: "s", userPrompt: "u" }),
      "not_configured",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("streamAssistantCompletion", () => {
  it("streams SSE content, sends a strict JSON-schema request and returns the full text", async () => {
    const fetchMock = mockFetch(() =>
      sseResponse([
        ": OPENROUTER PROCESSING\n\n",
        deltaLine('{"summary":"Hello'),
        'data: {"choices":[{"delta":{"content":" world."}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"\\"}"}}]}\n\n',
        "data: [DONE]\n\n",
        deltaLine("ignored after done"),
      ]),
    );
    const deltas: string[] = [];

    const text = await streamAssistantCompletion({
      systemPrompt: "System rules",
      userPrompt: "User prompt",
      onDelta: (chunk) => deltas.push(chunk),
    });

    expect(text).toBe('{"summary":"Hello world."}');
    expect(deltas).toEqual(['{"summary":"Hello', " world.", '"}']);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-key");
    expect(headers["X-Title"]).toBe("Contour Learning Hub");
    expect(headers["HTTP-Referer"]).toBeUndefined();

    const body = JSON.parse(String(init?.body));
    expect(body.model).toBe(DEFAULT_OPENROUTER_MODEL);
    expect(body.stream).toBe(true);
    expect(body.reasoning).toEqual({ enabled: false });
    expect(body.messages).toEqual([
      { role: "system", content: "System rules" },
      { role: "user", content: "User prompt" },
    ]);
    expect(body.response_format).toEqual({
      type: "json_schema",
      json_schema: {
        name: "brief_feedback",
        strict: true,
        schema: BRIEF_FEEDBACK_JSON_SCHEMA,
      },
    });
  });

  it("adds attribution headers from NEXT_PUBLIC_SITE_URL when configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://app.example.test/path");
    const fetchMock = mockFetch(() =>
      sseResponse([deltaLine("ok"), "data: [DONE]\n\n"]),
    );

    await streamAssistantCompletion({ systemPrompt: "s", userPrompt: "u" });

    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers["HTTP-Referer"]).toBe("https://app.example.test");
  });

  it("retries once without response_format when the upstream rejects structured output", async () => {
    const fetchMock = mockFetch((_url, init) => {
      const body = JSON.parse(String(init?.body));
      if (body.response_format) {
        return new Response(
          JSON.stringify({ error: { message: "response_format is not supported" } }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }
      return sseResponse([deltaLine("fallback ok"), "data: [DONE]\n\n"]);
    });

    const text = await streamAssistantCompletion({
      systemPrompt: "s",
      userPrompt: "u",
    });

    expect(text).toBe("fallback ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(firstBody.response_format).toBeDefined();
    expect(secondBody.response_format).toBeUndefined();
  });

  it("retries without the reasoning flag when the upstream rejects it", async () => {
    const fetchMock = mockFetch((_url, init) => {
      const body = JSON.parse(String(init?.body));
      if (body.reasoning) {
        return new Response(
          JSON.stringify({ error: { message: "reasoning is not supported" } }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }
      return sseResponse([deltaLine("ok"), "data: [DONE]\n\n"]);
    });

    const text = await streamAssistantCompletion({
      systemPrompt: "s",
      userPrompt: "u",
    });

    expect(text).toBe("ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(firstBody.reasoning).toEqual({ enabled: false });
    expect(secondBody.reasoning).toBeUndefined();
    expect(secondBody.response_format).toBeDefined();
  });

  it("reassembles SSE lines and multibyte UTF-8 split across network chunks", async () => {
    const first = deltaLine("Hel—lo ");
    const second = 'data: {"choices":[{"delta":{"content":"w\\u00f6rld."}}]}\n\ndata: [DONE]\n\n';
    const payload = `${first}${second}`;
    const bytes = new TextEncoder().encode(payload);
    const emDashBytes = new TextEncoder().encode("—");
    const dashStart = Buffer.from(bytes).indexOf(Buffer.from(emDashBytes));
    expect(dashStart).toBeGreaterThan(0);
    const cuts = [10, dashStart + 1, dashStart + 2, bytes.length - 20];

    const parts: Uint8Array[] = [];
    let previous = 0;
    for (const cut of cuts) {
      parts.push(bytes.slice(previous, cut));
      previous = cut;
    }
    parts.push(bytes.slice(previous));
    mockFetch(
      () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              for (const part of parts) controller.enqueue(part);
              controller.close();
            },
          }),
          { status: 200, headers: { "Content-Type": "text/event-stream" } },
        ),
    );
    const deltas: string[] = [];

    const text = await streamAssistantCompletion({
      systemPrompt: "s",
      userPrompt: "u",
      onDelta: (chunk) => deltas.push(chunk),
    });

    expect(text).toBe("Hel—lo wörld.");
    expect(deltas.join("")).toBe(text);
  });

  it("drops both optional parameters in sequence when the upstream rejects each", async () => {
    const fetchMock = mockFetch((_url, init) => {
      const body = JSON.parse(String(init?.body));
      if (body.response_format) {
        return new Response(
          JSON.stringify({ error: { message: "response_format is not supported" } }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }
      if (body.reasoning) {
        return new Response(
          JSON.stringify({ error: { message: "reasoning is not supported" } }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }
      return sseResponse([deltaLine("third time lucky"), "data: [DONE]\n\n"]);
    });

    const text = await streamAssistantCompletion({
      systemPrompt: "s",
      userPrompt: "u",
    });

    expect(text).toBe("third time lucky");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const bodies = fetchMock.mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)),
    );
    expect(bodies[0].response_format).toBeDefined();
    expect(bodies[0].reasoning).toEqual({ enabled: false });
    expect(bodies[1].response_format).toBeUndefined();
    expect(bodies[1].reasoning).toEqual({ enabled: false });
    expect(bodies[2].response_format).toBeUndefined();
    expect(bodies[2].reasoning).toBeUndefined();
  });

  it("does not retry other 400 errors", async () => {
    const fetchMock = mockFetch(
      () =>
        new Response(JSON.stringify({ error: { message: "bad model id" } }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
    );

    await expectProviderError(
      streamAssistantCompletion({ systemPrompt: "s", userPrompt: "u" }),
      "http_error",
      400,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps non-OK responses to http_error with status", async () => {
    mockFetch(
      () =>
        new Response(JSON.stringify({ error: { message: "rate limited" } }), {
          status: 429,
          headers: { "Content-Type": "application/json" },
        }),
    );

    await expectProviderError(
      streamAssistantCompletion({ systemPrompt: "s", userPrompt: "u" }),
      "http_error",
      429,
    );
  });

  it("throws on an error event inside the SSE stream", async () => {
    mockFetch(() =>
      sseResponse([
        deltaLine('{"summary":"partial'),
        `data: ${JSON.stringify({ error: { code: 502, message: "provider down" } })}\n\n`,
      ]),
    );

    await expectProviderError(
      streamAssistantCompletion({ systemPrompt: "s", userPrompt: "u" }),
      "http_error",
      502,
    );
  });

  it("accepts a non-streamed JSON completion", async () => {
    mockFetch(
      () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"summary":"plain json"}' } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    const deltas: string[] = [];

    const text = await streamAssistantCompletion({
      systemPrompt: "s",
      userPrompt: "u",
      onDelta: (chunk) => deltas.push(chunk),
    });

    expect(text).toBe('{"summary":"plain json"}');
    expect(deltas).toEqual(['{"summary":"plain json"}']);
  });

  it("rejects an empty completion and maps network/abort failures safely", async () => {
    mockFetch(() => sseResponse(["data: [DONE]\n\n"]));
    await expectProviderError(
      streamAssistantCompletion({ systemPrompt: "s", userPrompt: "u" }),
      "invalid_response",
    );

    mockFetch(
      () =>
        new Response(
          JSON.stringify({ choices: [{ message: { content: null } }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    await expectProviderError(
      streamAssistantCompletion({ systemPrompt: "s", userPrompt: "u" }),
      "invalid_response",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("fetch failed")),
    );
    await expectProviderError(
      streamAssistantCompletion({ systemPrompt: "s", userPrompt: "u" }),
      "network_error",
    );

    const abortError = Object.assign(new Error("aborted"), {
      name: "AbortError",
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(abortError));
    await expectProviderError(
      streamAssistantCompletion({ systemPrompt: "s", userPrompt: "u" }),
      "aborted",
    );
  });

  it("does not call onDelta or throw synchronously when the request is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    mockFetch((_url, init) => {
      expect(init?.signal?.aborted).toBe(true);
      return Promise.reject(
        Object.assign(new Error("aborted"), { name: "AbortError" }),
      );
    });
    const deltas: string[] = [];

    await expectProviderError(
      streamAssistantCompletion({
        systemPrompt: "s",
        userPrompt: "u",
        signal: controller.signal,
        onDelta: (chunk) => deltas.push(chunk),
      }),
      "aborted",
    );
    expect(deltas).toEqual([]);
  });
});
