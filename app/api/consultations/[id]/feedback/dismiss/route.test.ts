import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/consultations/[id]/feedback/dismiss/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { CONSULTATION_ID, makeAuthResult } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);

function makeDb(options: { allow?: boolean; data?: boolean; error?: { code?: string; message: string } } = {}) {
  const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
  return {
    rpcCalls,
    client: {
      rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
        rpcCalls.push({ fn, args });
        if (fn === "consume_rate_limit") return { data: options.allow ?? true, error: null };
        if (options.error) return { data: null, error: options.error };
        return { data: options.data ?? true, error: null };
      }),
    },
  };
}

function invoke(
  db: ReturnType<typeof makeDb>,
  id = CONSULTATION_ID,
  headers: Record<string, string> = {},
) {
  mockedRequireApiContext.mockResolvedValue(makeAuthResult({ supabase: db.client }));
  return POST(
    new Request(`http://localhost:3000/api/consultations/${id}/feedback/dismiss`, {
      method: "POST",
      headers,
    }),
    { params: Promise.resolve({ id }) },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/consultations/:id/feedback/dismiss", () => {
  it("returns the auth failure response", async () => {
    mockedRequireApiContext.mockResolvedValue({
      context: null,
      response: jsonError("unauthenticated", "Sign in to continue.", 401),
    });
    const response = await POST(
      new Request("http://localhost:3000/api/consultations/x/feedback/dismiss", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: CONSULTATION_ID }) },
    );
    expect(response.status).toBe(401);
  });

  it("dismisses the caller's pending invite through the RPC", async () => {
    const db = makeDb();
    const response = await invoke(db);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { dismissed: true } });
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "feedback_save" } },
      {
        fn: "dismiss_my_feedback_invite",
        args: { p_consultation_id: CONSULTATION_ID },
      },
    ]);
  });

  it("returns false without failing when nothing was pending", async () => {
    const db = makeDb({ data: false });
    const response = await invoke(db);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { dismissed: false } });
  });

  it("rejects cross-origin, malformed ids, exhausted quotas and RPC errors", async () => {
    const db = makeDb();
    expect((await invoke(db, CONSULTATION_ID, { Origin: "https://evil.example" })).status).toBe(403);
    expect((await invoke(makeDb(), "not-a-uuid")).status).toBe(404);
    expect((await invoke(makeDb({ allow: false }))).status).toBe(429);

    const failed = await invoke(makeDb({ error: { code: "P0001", message: "Feedback already submitted." } }));
    expect(failed.status).toBe(409);
    expect((await failed.json()).error.message).toBe("Feedback already submitted.");
  });
});
