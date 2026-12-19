import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PATCH } from "@/app/api/admin/leave/[id]/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { makeAuthResult } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);
const LEAVE_ID = "dddddddd-0000-4000-8000-000000000001";

type RpcCall = { fn: string; args: Record<string, unknown> };

function makeDb(
  options: {
    allow?: boolean;
    review?: unknown;
    error?: { code?: string; message: string };
  } = {},
) {
  const rpcCalls: RpcCall[] = [];
  const client = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
      rpcCalls.push({ fn, args });
      if (fn === "consume_rate_limit") return { data: options.allow ?? true, error: null };
      if (options.error) return { data: null, error: options.error };
      return {
        data: options.review ?? {
          status: "approved",
          decision_note: null,
          affected_sessions: 2,
        },
        error: null,
      };
    }),
  };
  return { client, rpcCalls };
}

async function invoke(
  db: ReturnType<typeof makeDb>,
  body: unknown,
  options: {
    id?: string;
    raw?: string;
    headers?: Record<string, string>;
    auth?: boolean;
  } = {},
) {
  if (options.auth === false) {
    mockedRequireApiContext.mockResolvedValue({
      context: null,
      response: jsonError("unauthenticated", "Sign in to continue.", 401),
    });
  } else {
    mockedRequireApiContext.mockResolvedValue(
      makeAuthResult({ supabase: db.client, roles: ["coordinator"] }),
    );
  }
  const id = options.id ?? LEAVE_ID;
  return PATCH(
    new Request(`http://localhost:3000/api/admin/leave/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...options.headers },
      body: options.raw ?? JSON.stringify(body),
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

describe("PATCH /api/admin/leave/:id", () => {
  it("guards auth, origin, id, body and schema before reviewing", async () => {
    const db = makeDb();
    expect((await invoke(db, { decision: "approved" }, { auth: false })).status).toBe(401);
    expect(
      (
        await invoke(
          db,
          { decision: "approved" },
          { headers: { Origin: "https://evil.example" } },
        )
      ).status,
    ).toBe(403);
    expect((await invoke(db, { decision: "approved" }, { id: "not-a-uuid" })).status).toBe(
      404,
    );
    expect((await invoke(db, {}, { raw: "{" })).status).toBe(400);
    expect(
      (
        await invoke(db, { decision: "approved" }, { headers: { "Content-Type": "text/plain" } })
      ).status,
    ).toBe(415);
    expect((await invoke(db, { decision: "maybe" })).status).toBe(422);
    expect((await invoke(db, { decision: "declined" })).status).toBe(422);
    expect((await invoke(db, { decision: "declined", note: "   " })).status).toBe(422);
    expect(
      (await invoke(db, { decision: "approved", note: "x".repeat(501) })).status,
    ).toBe(422);
    expect(db.rpcCalls.filter((call) => call.fn === "review_tutor_leave")).toEqual([]);
  });

  it("returns 429 when the leave_request quota is exhausted", async () => {
    const db = makeDb({ allow: false });
    const response = await invoke(db, { decision: "approved" });
    expect(response.status).toBe(429);
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "leave_request" } },
    ]);
  });

  it("forwards approval notes (trimmed) and declined reasons to review_tutor_leave", async () => {
    const approvedDb = makeDb();
    const approved = await invoke(
      approvedDb,
      { decision: "approved", note: "  Cover arranged.  " },
    );
    expect(approved.status).toBe(200);
    expect(await approved.json()).toEqual({
      data: {
        review: { status: "approved", decision_note: null, affected_sessions: 2 },
      },
    });
    expect(approvedDb.rpcCalls.at(-1)).toEqual({
      fn: "review_tutor_leave",
      args: { p_leave_id: LEAVE_ID, p_decision: "approved", p_note: "Cover arranged." },
    });

    const declinedReview = {
      status: "declined",
      decision_note: "Too short notice.",
      affected_sessions: 0,
    };
    const declinedDb = makeDb({ review: declinedReview });
    const declined = await invoke(declinedDb, {
      decision: "declined",
      note: "  Too short notice.  ",
    });
    expect(declined.status).toBe(200);
    expect(await declined.json()).toEqual({ data: { review: declinedReview } });
    expect(declinedDb.rpcCalls.at(-1)).toEqual({
      fn: "review_tutor_leave",
      args: {
        p_leave_id: LEAVE_ID,
        p_decision: "declined",
        p_note: "Too short notice.",
      },
    });

    const bareApprovalDb = makeDb();
    await invoke(bareApprovalDb, { decision: "approved" });
    expect(bareApprovalDb.rpcCalls.at(-1)).toEqual({
      fn: "review_tutor_leave",
      args: { p_leave_id: LEAVE_ID, p_decision: "approved", p_note: undefined },
    });
  });

  it.each([
    [{ code: "42501", message: "You do not have permission to review leave." }, 403],
    [{ code: "P0002", message: "Leave request not found." }, 404],
    [{ code: "P0001", message: "This leave request has already been reviewed." }, 409],
    [{ code: "22023", message: "Add a reason for declining leave." }, 422],
    [{ code: "XX000", message: "unexpected" }, 500],
  ])("maps review error %j to status %i", async (error, status) => {
    const db = makeDb({ error });
    expect((await invoke(db, { decision: "approved" })).status).toBe(status);
  });
});
