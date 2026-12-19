import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PATCH } from "@/app/api/admin/feedback/[id]/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { makeAuthResult } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);
const FEEDBACK_ID = "e1000001-0000-4000-8000-000000000001";

type RpcCall = { fn: string; args: Record<string, unknown> };

function makeDb(options: { allow?: boolean; result?: unknown; error?: { code?: string; message: string; constraint?: string } } = {}) {
  const rpcCalls: RpcCall[] = [];
  const client = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
      rpcCalls.push({ fn, args });
      if (fn === "consume_rate_limit") return { data: options.allow ?? true, error: null };
      if (options.error) return { data: null, error: options.error };
      return {
        data: options.result !== undefined ? options.result : { ok: true },
        error: null,
      };
    }),
  };
  return { client, rpcCalls };
}

async function invoke(
  db: ReturnType<typeof makeDb>,
  body: unknown,
  options: { id?: string; raw?: string; headers?: Record<string, string>; auth?: boolean } = {},
) {
  if (options.auth === false) {
    mockedRequireApiContext.mockResolvedValue({
      context: null,
      response: jsonError("unauthenticated", "Sign in to continue.", 401),
    });
  } else {
    mockedRequireApiContext.mockResolvedValue(
      makeAuthResult({
        supabase: db.client,
        roles: ["coordinator"],
        user: { id: "44444444-4444-4444-8444-444444444444", email: "coordinator@contour.example" },
      }),
    );
  }
  const id = options.id ?? FEEDBACK_ID;
  return PATCH(
    new Request(`http://localhost:3000/api/admin/feedback/${id}`, {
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

describe("PATCH /api/admin/feedback/:id", () => {
  it("guards auth, origin, id, body and schema before writing", async () => {
    const db = makeDb();
    expect((await invoke(db, { action: "claim" }, { auth: false })).status).toBe(401);
    expect((await invoke(db, { action: "claim" }, { headers: { Origin: "https://evil.example" } })).status).toBe(403);
    expect((await invoke(db, { action: "claim" }, { id: "not-a-uuid" })).status).toBe(404);
    expect((await invoke(db, {}, { raw: "{" })).status).toBe(400);
    expect((await invoke(db, { action: "claim" }, { headers: { "Content-Type": "text/plain" } })).status).toBe(415);
    expect((await invoke(db, { action: "delete" })).status).toBe(422);
    expect((await invoke(db, { action: "resolve" })).status).toBe(422);
    expect((await invoke(db, { action: "close" })).status).toBe(422);
    expect((await invoke(db, { action: "reveal", reason: "no" })).status).toBe(422);
    expect(db.rpcCalls).toEqual([]);
  });

  it("returns 429 when feedback_triage quota is exhausted", async () => {
    const db = makeDb({ allow: false });
    const response = await invoke(db, { action: "claim" });
    expect(response.status).toBe(429);
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "feedback_triage" } },
    ]);
  });

  it("maps reveal, flag, unflag, void and add_note to their RPCs", async () => {
    const cases: Array<{ body: Record<string, unknown>; fn: string; args: Record<string, unknown> }> = [
      {
        body: { action: "reveal", reason: "Needs safeguarding review" },
        fn: "reveal_feedback_student",
        args: { p_feedback_id: FEEDBACK_ID, p_reason: "Needs safeguarding review" },
      },
      {
        body: { action: "flag", reason: "Safeguarding concern" },
        fn: "set_feedback_flag",
        args: { p_feedback_id: FEEDBACK_ID, p_flagged: true, p_reason: "Safeguarding concern" },
      },
      {
        body: { action: "unflag" },
        fn: "set_feedback_flag",
        args: { p_feedback_id: FEEDBACK_ID, p_flagged: false },
      },
      {
        body: { action: "void", reason: "Duplicate test response" },
        fn: "void_consultation_feedback",
        args: { p_feedback_id: FEEDBACK_ID, p_reason: "Duplicate test response" },
      },
      {
        body: { action: "add_note", body: "Parent replied by email." },
        fn: "add_feedback_follow_up_note",
        args: { p_feedback_id: FEEDBACK_ID, p_body: "Parent replied by email." },
      },
    ];

    for (const testCase of cases) {
      const db = makeDb({ result: { done: true } });
      const response = await invoke(db, testCase.body);
      expect(response.status, testCase.fn).toBe(200);
      expect(await response.json()).toEqual({ data: { done: true } });
      expect(db.rpcCalls).toEqual([
        { fn: "consume_rate_limit", args: { p_action: "feedback_triage" } },
        { fn: testCase.fn, args: testCase.args },
      ]);
    }
  });

  it("maps follow-up actions with optional resolution and notes", async () => {
    const cases: Array<{ body: Record<string, unknown>; args: Record<string, unknown> }> = [
      {
        body: { action: "claim" },
        args: {
          p_feedback_id: FEEDBACK_ID,
          p_action: "claim",
          p_resolution_code: undefined,
          p_resolution_note: undefined,
        },
      },
      {
        body: { action: "contacted", note: "  Emailed student.  " },
        args: {
          p_feedback_id: FEEDBACK_ID,
          p_action: "contacted",
          p_resolution_code: undefined,
          p_resolution_note: "Emailed student.",
        },
      },
      {
        body: { action: "resolve", resolutionCode: "rebooked", note: "Booked next week." },
        args: {
          p_feedback_id: FEEDBACK_ID,
          p_action: "resolve",
          p_resolution_code: "rebooked",
          p_resolution_note: "Booked next week.",
        },
      },
      {
        body: { action: "close", note: "Student did not reply." },
        args: {
          p_feedback_id: FEEDBACK_ID,
          p_action: "close",
          p_resolution_code: undefined,
          p_resolution_note: "Student did not reply.",
        },
      },
    ];

    for (const testCase of cases) {
      const db = makeDb();
      const response = await invoke(db, testCase.body);
      expect(response.status).toBe(200);
      expect(db.rpcCalls[1]).toEqual({
        fn: "update_feedback_follow_up",
        args: testCase.args,
      });
    }
  });

  it("returns updated:true when an RPC yields no data, and maps RPC errors", async () => {
    const voided = makeDb({ result: null });
    const voidResponse = await invoke(voided, { action: "void", reason: "Invalid test entry" });
    expect(voidResponse.status).toBe(200);
    expect(await voidResponse.json()).toEqual({ data: { updated: true } });

    const conflicts = [
      [{ code: "P0001", message: "This follow-up is already closed." }, 409, "conflict"],
      [{ code: "P0002", message: "Feedback not found." }, 404, "not_found"],
      [{ code: "42501", message: "You do not have permission." }, 403, "forbidden"],
      [{ code: "XX000", message: "boom" }, 500, "internal_error"],
    ] as const;
    for (const [error, status, code] of conflicts) {
      const db = makeDb({ error });
      const response = await invoke(db, { action: "claim" });
      expect(response.status).toBe(status);
      expect((await response.json()).error.code).toBe(code);
    }
  });
});
