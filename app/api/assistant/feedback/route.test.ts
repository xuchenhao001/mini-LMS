import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/assistant/feedback/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { makeAuthResult, STUDENT_ID } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);

const URL = "http://localhost:3000/api/assistant/feedback";

type DbOptions = {
  allow?: boolean;
  insertError?: { code?: string; message: string };
  insertId?: string;
};

function makeDb(options: DbOptions = {}) {
  const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
  const inserts: Record<string, unknown>[] = [];
  const selectColumns: string[] = [];

  const rpc = vi.fn(
    async (fn: string, args: Record<string, unknown> = {}) => {
      rpcCalls.push({ fn, args });
      if (fn === "consume_rate_limit") {
        return { data: options.allow ?? true, error: null };
      }
      return { data: null, error: { message: `unexpected rpc ${fn}` } };
    },
  );

  const from = vi.fn((table: string) => {
    if (table !== "assistant_feedback") {
      throw new Error(`unexpected table ${table}`);
    }
    return {
      insert: (payload: Record<string, unknown>) => {
        inserts.push(payload);
        return {
          select: (columns: string) => {
            selectColumns.push(columns);
            return {
              single: async () =>
                options.insertError
                  ? { data: null, error: options.insertError }
                  : { data: { id: options.insertId ?? "feedback-1" }, error: null },
            };
          },
        };
      },
    };
  });

  return {
    client: { rpc, from },
    rpcCalls,
    inserts,
    selectColumns,
    from,
  };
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

const VALID = {
  rating: "up",
  mode: "ai",
  citationSlugs: ["vce-mathematical-methods", "ucat-test-format"],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/assistant/feedback", () => {
  it("returns 401 for unauthenticated requests", async () => {
    mockUnauthenticated();

    const response = await POST(postRequest(VALID));

    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe("unauthenticated");
  });

  it("rejects cross-origin requests and writes nothing", async () => {
    const db = authenticate();

    const response = await POST(
      postRequest(VALID, { headers: { Origin: "https://evil.example" } }),
    );

    expect(response.status).toBe(403);
    expect(db.rpcCalls).toEqual([]);
    expect(db.inserts).toEqual([]);
  });

  it("returns 429 when the assistant_feedback quota is exhausted", async () => {
    const db = authenticate(makeDb({ allow: false }));

    const response = await POST(postRequest(VALID));

    expect(response.status).toBe(429);
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "assistant_feedback" } },
    ]);
    expect(db.inserts).toEqual([]);
  });

  it("validates content type, JSON syntax and the strict schema", async () => {
    const db = authenticate();

    const wrongType = await POST(
      new Request(URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify(VALID),
      }),
    );
    expect(wrongType.status).toBe(415);

    const malformed = await POST(postRequest({}, { raw: "{" }));
    expect(malformed.status).toBe(400);

    const badRating = await POST(
      postRequest({ ...VALID, rating: "meh" }),
    );
    expect(badRating.status).toBe(422);

    const badSlug = await POST(
      postRequest({ ...VALID, citationSlugs: ["Not A Slug"] }),
    );
    expect(badSlug.status).toBe(422);

    const tooManySlugs = await POST(
      postRequest({
        ...VALID,
        citationSlugs: Array.from({ length: 11 }, (_, index) => `doc-${index}`),
      }),
    );
    expect(tooManySlugs.status).toBe(422);

    const forgedOwner = await POST(
      postRequest({ ...VALID, userId: "someone-else" }),
    );
    expect(forgedOwner.status).toBe(422);

    expect(db.inserts).toEqual([]);
    expect(db.from).not.toHaveBeenCalled();
    expect(db.rpcCalls.every((call) => call.fn === "consume_rate_limit")).toBe(
      true,
    );
  });

  it("records a helpful rating for the signed-in user and returns 201", async () => {
    const db = authenticate();

    const response = await POST(
      postRequest(VALID, { headers: { Origin: URL } }),
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );
    expect(response.headers.get("vary")).toBe("Cookie");
    expect(await response.json()).toEqual({ data: { id: "feedback-1" } });

    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "assistant_feedback" } },
    ]);
    expect(db.inserts).toEqual([
      {
        user_id: STUDENT_ID,
        rating: 1,
        mode: "ai",
        citation_slugs: ["vce-mathematical-methods", "ucat-test-format"],
      },
    ]);
    expect(db.selectColumns).toEqual(["id"]);
  });

  it("maps a down rating to -1 and defaults missing citationSlugs to an empty array", async () => {
    const db = authenticate(makeDb({ insertId: "feedback-2" }));

    const response = await POST(
      postRequest({ rating: "down", mode: "fallback" }),
    );

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ data: { id: "feedback-2" } });
    expect(db.inserts).toEqual([
      {
        user_id: STUDENT_ID,
        rating: -1,
        mode: "fallback",
        citation_slugs: [],
      },
    ]);
  });

  it("returns a generic 500 and logs when the insert fails", async () => {
    authenticate(
      makeDb({ insertError: { code: "42501", message: "rls denied" } }),
    );

    const response = await POST(postRequest(VALID));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: {
        code: "internal_error",
        message: "Could not save your feedback. Try again.",
      },
    });
    expect(console.error).toHaveBeenCalledWith(
      "POST /api/assistant/feedback failed:",
      "42501",
      "rls denied",
    );
  });
});
