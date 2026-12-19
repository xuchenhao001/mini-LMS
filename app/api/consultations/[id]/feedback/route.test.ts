import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PUT } from "@/app/api/consultations/[id]/feedback/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import {
  CONSULTATION_ID,
  makeAuthResult,
} from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);

type RpcError = { code?: string; message: string };

function makeDb(options: { allow?: boolean; rpcError?: RpcError; data?: unknown } = {}) {
  const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
  const client = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
      rpcCalls.push({ fn, args });
      if (fn === "consume_rate_limit") {
        return { data: options.allow ?? true, error: null };
      }
      if (fn === "save_consultation_feedback") {
        return options.rpcError
          ? { data: null, error: options.rpcError }
          : {
              data: options.data ?? {
                id: "feedback-1",
                outcome: args.p_outcome,
                follow_up_requested: args.p_follow_up_requested,
              },
              error: null,
            };
      }
      return { data: null, error: { message: `unexpected rpc ${fn}` } };
    }),
  };
  return { client, rpcCalls };
}

function authenticate(db: ReturnType<typeof makeDb>) {
  mockedRequireApiContext.mockResolvedValue(
    makeAuthResult({ supabase: db.client }),
  );
}

async function invoke(
  db: ReturnType<typeof makeDb>,
  body: unknown,
  options: {
    raw?: string;
    headers?: Record<string, string>;
    id?: string;
  } = {},
) {
  authenticate(db);
  const id = options.id ?? CONSULTATION_ID;
  return PUT(
    new Request(`http://localhost:3000/api/consultations/${id}/feedback`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...options.headers },
      body: options.raw ?? JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

const VALID = {
  outcome: "not_solved",
  reasonCodes: ["ran_out_of_time"],
  comment: "We did not finish the last topic.",
  followUpRequested: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PUT /api/consultations/:id/feedback", () => {
  it("returns 401 for unauthenticated requests", async () => {
    mockedRequireApiContext.mockResolvedValue({
      context: null,
      response: jsonError("unauthenticated", "Sign in to continue.", 401),
    });
    const response = await PUT(
      new Request(
        `http://localhost:3000/api/consultations/${CONSULTATION_ID}/feedback`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(VALID),
        },
      ),
      { params: Promise.resolve({ id: CONSULTATION_ID }) },
    );
    expect(response.status).toBe(401);
  });

  it("rejects cross-origin requests before calling any RPC", async () => {
    const db = makeDb();
    const response = await invoke(db, VALID, {
      headers: { Origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
    expect(db.rpcCalls).toEqual([]);
  });

  it("returns 404 for a malformed consultation id", async () => {
    const db = makeDb();
    const response = await invoke(db, VALID, { id: "not-a-uuid" });
    expect(response.status).toBe(404);
    expect(db.rpcCalls).toEqual([]);
  });

  it("validates content type, JSON, outcome, reasons and comment length", async () => {
    const db = makeDb();

    const wrongType = await invoke(db, VALID, {
      headers: { "Content-Type": "text/plain" },
    });
    expect(wrongType.status).toBe(415);

    const malformed = await invoke(db, {}, { raw: "{" });
    expect(malformed.status).toBe(400);

    const badOutcome = await invoke(db, { outcome: "maybe" });
    expect(badOutcome.status).toBe(422);

    const mismatchedReason = await invoke(db, {
      outcome: "solved",
      reasonCodes: ["ran_out_of_time"],
    });
    expect(mismatchedReason.status).toBe(422);

    const forged = await invoke(db, { ...VALID, studentId: "forged" });
    expect(forged.status).toBe(422);

    const longComment = await invoke(db, {
      outcome: "partly",
      comment: "x".repeat(1001),
    });
    expect(longComment.status).toBe(422);

    expect(db.rpcCalls).toEqual([]);
  });

  it("returns 429 when the feedback_save quota is exhausted", async () => {
    const db = makeDb({ allow: false });
    const response = await invoke(db, VALID);
    expect(response.status).toBe(429);
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "feedback_save" } },
    ]);
  });

  it("saves feedback through the RPC and maps camelCase to database args", async () => {
    const db = makeDb();
    const response = await invoke(db, VALID);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );
    expect(await response.json()).toEqual({
      data: {
        id: "feedback-1",
        outcome: "not_solved",
        follow_up_requested: true,
      },
    });
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "feedback_save" } },
      {
        fn: "save_consultation_feedback",
        args: {
          p_consultation_id: CONSULTATION_ID,
          p_outcome: "not_solved",
          p_reason_codes: ["ran_out_of_time"],
          p_comment: "We did not finish the last topic.",
          p_follow_up_requested: true,
        },
      },
    ]);
  });

  it("omits empty comments and defaults missing arrays", async () => {
    const db = makeDb();
    const response = await invoke(db, {
      outcome: "solved",
      comment: "   ",
    });
    expect(response.status).toBe(200);
    expect(db.rpcCalls[1]).toEqual({
      fn: "save_consultation_feedback",
      args: {
        p_consultation_id: CONSULTATION_ID,
        p_outcome: "solved",
        p_reason_codes: [],
        p_comment: undefined,
        p_follow_up_requested: false,
      },
    });
  });

  it.each([
    [{ code: "P0001", message: "The feedback window for this consultation has closed." }, 409, "conflict"],
    [{ code: "P0002", message: "Consultation not found." }, 404, "not_found"],
    [{ code: "42501", message: "You do not have permission to submit feedback." }, 403, "forbidden"],
    [{ code: "22023", message: "Choose valid reasons for this answer." }, 422, "validation_error"],
    [{ code: "XX000", message: "boom" }, 500, "internal_error"],
  ] as const)("maps RPC error %j to HTTP status", async (rpcError, status, code) => {
    const db = makeDb({ rpcError });
    const response = await invoke(db, VALID);
    expect(response.status).toBe(status);
    expect((await response.json()).error.code).toBe(code);
  });

  it("logs unexpected RPC failures and returns a safe message", async () => {
    const db = makeDb({ rpcError: { code: "XX000", message: "boom" } });
    const response = await invoke(db, VALID);
    expect(response.status).toBe(500);
    expect((await response.json()).error.message).toBe(
      "Could not save your feedback. Try again.",
    );
    expect(console.error).toHaveBeenCalledWith(
      "PUT /api/consultations/:id/feedback failed:",
      "XX000",
      "boom",
    );
  });
});
