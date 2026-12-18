import { describe, expect, it } from "vitest";

import {
  isAllowedOrigin,
  jsonBodyError,
  jsonError,
  jsonOk,
  MAX_JSON_BODY_BYTES,
  readJsonBody,
} from "@/lib/api/http";

const URL = "http://localhost:3000/api/consultations";

function jsonRequest(body: string, headers: Record<string, string> = {}): Request {
  return new Request(URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
}

describe("readJsonBody", () => {
  it("parses a JSON body that declares application/json", async () => {
    await expect(readJsonBody(jsonRequest('{"a":1}'))).resolves.toEqual({
      ok: true,
      value: { a: 1 },
    });
  });

  it("accepts a charset parameter on the content type", async () => {
    await expect(
      readJsonBody(jsonRequest('{"ok":true}', { "Content-Type": "application/json; charset=utf-8" })),
    ).resolves.toEqual({ ok: true, value: { ok: true } });
  });

  it.each([
    ["missing content type", undefined],
    ["text/plain", "text/plain"],
    ["form encoded", "application/x-www-form-urlencoded"],
    ["multipart", "multipart/form-data; boundary=x"],
  ])("rejects a %s body as unsupported_media_type", async (_label, contentType) => {
    const headers: Record<string, string> = {};
    if (contentType) headers["Content-Type"] = contentType;
    else headers["Content-Type"] = "";

    const result = await readJsonBody(
      new Request(URL, { method: "POST", headers, body: '{"a":1}' }),
    );

    expect(result).toEqual({ ok: false, reason: "unsupported_media_type" });
  });

  it("reports malformed JSON as invalid_json", async () => {
    await expect(readJsonBody(jsonRequest('{"a":'))).resolves.toEqual({
      ok: false,
      reason: "invalid_json",
    });
  });

  it("reports an empty application/json body as invalid_json", async () => {
    await expect(readJsonBody(jsonRequest(""))).resolves.toEqual({
      ok: false,
      reason: "invalid_json",
    });
  });

  it("decodes multi-byte UTF-8 characters split across stream chunks", async () => {
    const bytes = new TextEncoder().encode('{"reason":"café ☕"}');
    // Split inside the two-byte "é" sequence (index 14 is midway through it).
    const chunks = [bytes.slice(0, 14), bytes.slice(14, 15), bytes.slice(15)];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    });
    const request = new Request(URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);

    await expect(readJsonBody(request)).resolves.toEqual({
      ok: true,
      value: { reason: "café ☕" },
    });
  });

  it("rejects a body whose declared Content-Length exceeds the limit", async () => {
    const body = JSON.stringify({ value: "x".repeat(MAX_JSON_BODY_BYTES) });
    const result = await readJsonBody(jsonRequest(body));

    expect(result).toEqual({ ok: false, reason: "payload_too_large" });
  });

  it("accepts a body at exactly the limit and rejects one byte over", async () => {
    const atLimit = `"${"x".repeat(MAX_JSON_BODY_BYTES - 2)}"`;
    expect(atLimit.length).toBe(MAX_JSON_BODY_BYTES);
    await expect(readJsonBody(jsonRequest(atLimit))).resolves.toEqual({
      ok: true,
      value: "x".repeat(MAX_JSON_BODY_BYTES - 2),
    });

    const overLimit = `"${"x".repeat(MAX_JSON_BODY_BYTES - 1)}"`;
    await expect(readJsonBody(jsonRequest(overLimit))).resolves.toEqual({
      ok: false,
      reason: "payload_too_large",
    });
  });

  it("enforces the limit while streaming even without a Content-Length header", async () => {
    const chunks = [
      new TextEncoder().encode('{"value":"'),
      new TextEncoder().encode("x".repeat(MAX_JSON_BODY_BYTES)),
      new TextEncoder().encode('"}'),
    ];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    });
    const request = new Request(URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);

    await expect(readJsonBody(request)).resolves.toEqual({
      ok: false,
      reason: "payload_too_large",
    });
  });

  it("honours a custom smaller limit", async () => {
    await expect(readJsonBody(jsonRequest('{"a":1}'), 4)).resolves.toEqual({
      ok: false,
      reason: "payload_too_large",
    });
  });
});

describe("jsonBodyError and response helpers", () => {
  it.each([
    ["unsupported_media_type", 415, "unsupported_media_type"],
    ["payload_too_large", 413, "payload_too_large"],
    ["invalid_json", 400, "bad_request"],
  ] as const)("maps %s to status %i with code %s", async (reason, status, code) => {
    const response = jsonBodyError(reason, "Send a JSON body.");
    const body = await response.json();

    expect(response.status).toBe(status);
    expect(body.error.code).toBe(code);
    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );
  });

  it("includes pagination on success envelopes only when supplied", async () => {
    const plain = await (await jsonOk([1])).json();
    const withPagination = await (
      await jsonOk([1], {
        pagination: { limit: 1, offset: 0, total: 2, hasMore: true },
      })
    ).json();

    expect(plain).toEqual({ data: [1] });
    expect(withPagination).toEqual({
      data: [1],
      pagination: { limit: 1, offset: 0, total: 2, hasMore: true },
    });
  });

  it("merges extra headers (e.g. Retry-After) into jsonError responses", async () => {
    const response = jsonError("rate_limited", "Slow down.", 429, undefined, {
      "Retry-After": "300",
    });

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("300");
    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );
  });
});

describe("isAllowedOrigin", () => {
  function request(headers: Record<string, string>, url = URL): Request {
    return new Request(url, { method: "POST", headers });
  }

  it("allows same-origin requests", () => {
    expect(
      isAllowedOrigin(
        request({ host: "localhost:3000", origin: "http://localhost:3000" }),
      ),
    ).toBe(true);
  });

  it("allows requests with no Origin header (non-browser clients)", () => {
    expect(isAllowedOrigin(request({ host: "localhost:3000" }))).toBe(true);
  });

  it("rejects cross-origin, malformed, null and non-http Origin headers", () => {
    expect(
      isAllowedOrigin(
        request({ host: "localhost:3000", origin: "https://evil.example" }),
      ),
    ).toBe(false);
    expect(isAllowedOrigin(request({ origin: "not a url" }))).toBe(false);
    expect(isAllowedOrigin(request({ origin: "null" }))).toBe(false);
    expect(
      isAllowedOrigin(request({ host: "localhost:3000", origin: "ftp://localhost:3000" })),
    ).toBe(false);
  });

  it("rejects a downgraded http Origin on an https request", () => {
    expect(
      isAllowedOrigin(
        request(
          { host: "lms.example", origin: "http://lms.example" },
          "https://lms.example/api/consultations",
        ),
      ),
    ).toBe(false);
  });

  it("rejects an Origin with a non-matching port", () => {
    expect(
      isAllowedOrigin(
        request(
          { host: "lms.example", origin: "https://lms.example:8443" },
          "https://lms.example/api/consultations",
        ),
      ),
    ).toBe(false);
  });

  it("normalises host casing and default ports when comparing Origin", () => {
    expect(
      isAllowedOrigin(
        request({
          host: "LOCALHOST:3000",
          origin: "http://localhost:3000",
        }),
      ),
    ).toBe(true);

    expect(
      isAllowedOrigin(
        request(
          {
            host: "internal:3000",
            "x-forwarded-host": "LMS.Example:443",
            "x-forwarded-proto": "https",
            origin: "https://lms.example",
          },
          "http://internal:3000/api/consultations",
        ),
      ),
    ).toBe(true);
  });

  it("respects reverse-proxy headers for the expected host and scheme", () => {
    expect(
      isAllowedOrigin(
        request(
          {
            host: "internal:3000",
            "x-forwarded-host": "lms.example, proxy.internal",
            origin: "https://lms.example",
          },
          "http://internal:3000/api/consultations",
        ),
      ),
    ).toBe(true);

    expect(
      isAllowedOrigin(
        request(
          {
            host: "internal:3000",
            "x-forwarded-host": "lms.example",
            "x-forwarded-proto": "https",
            origin: "http://lms.example",
          },
          "http://internal:3000/api/consultations",
        ),
      ),
    ).toBe(false);
  });
});
