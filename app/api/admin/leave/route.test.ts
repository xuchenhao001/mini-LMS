import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/admin/leave/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { makeAuthResult } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);
const TUTOR_ID = "55555555-5555-4555-8555-555555555555";
const LEAVE_ID = "dddddddd-0000-4000-8000-000000000002";
const VALID_BODY = {
  tutorId: TUTOR_ID,
  startsAt: "2030-06-15T00:00:00.000Z",
  endsAt: "2030-06-16T00:00:00.000Z",
  kind: "sick",
  note: "Same-day sick leave",
};

type RpcCall = { fn: string; args: Record<string, unknown> };

function makeDb(
  options: {
    allow?: boolean;
    data?: unknown;
    error?: { code?: string; message: string };
  } = {},
) {
  const rpcCalls: RpcCall[] = [];
  const client = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
      rpcCalls.push({ fn, args });
      if (fn === "consume_rate_limit") return { data: options.allow ?? true, error: null };
      if (options.error) return { data: null, error: options.error };
      return { data: options.data ?? LEAVE_ID, error: null };
    }),
  };
  return { client, rpcCalls };
}

async function invoke(
  db: ReturnType<typeof makeDb>,
  body: unknown,
  options: {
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
  return POST(
    new Request("http://localhost:3000/api/admin/leave", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...options.headers },
      body: options.raw ?? JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/admin/leave", () => {
  it("guards auth, origin, body and schema before recording leave", async () => {
    const db = makeDb();
    expect((await invoke(db, VALID_BODY, { auth: false })).status).toBe(401);
    expect(
      (await invoke(db, VALID_BODY, { headers: { Origin: "https://evil.example" } })).status,
    ).toBe(403);
    expect((await invoke(db, {}, { raw: "{" })).status).toBe(400);
    expect(
      (
        await invoke(db, VALID_BODY, {
          headers: { "Content-Type": "text/plain" },
        })
      ).status,
    ).toBe(415);
    expect(
      (
        await invoke(db, {
          ...VALID_BODY,
          endsAt: VALID_BODY.startsAt,
        })
      ).status,
    ).toBe(422);
    expect((await invoke(db, { ...VALID_BODY, tutorId: "bad" })).status).toBe(422);
    expect((await invoke(db, { ...VALID_BODY, kind: "holiday" })).status).toBe(422);
    expect(
      (await invoke(db, { ...VALID_BODY, note: "x".repeat(501) })).status,
    ).toBe(422);
    expect(db.rpcCalls.filter((call) => call.fn === "admin_create_tutor_leave")).toEqual([]);
  });

  it("returns 429 when the leave_request quota is exhausted", async () => {
    const db = makeDb({ allow: false });
    const response = await invoke(db, VALID_BODY);
    expect(response.status).toBe(429);
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "leave_request" } },
    ]);
  });

  it("records approved leave and returns 201 with the new id", async () => {
    const db = makeDb();
    const response = await invoke(db, { ...VALID_BODY, note: "  Same-day sick leave  " });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ data: { id: LEAVE_ID } });
    expect(db.rpcCalls.at(-1)).toEqual({
      fn: "admin_create_tutor_leave",
      args: {
        p_tutor_id: TUTOR_ID,
        p_starts_at: VALID_BODY.startsAt,
        p_ends_at: VALID_BODY.endsAt,
        p_kind: "sick",
        p_note: "Same-day sick leave",
      },
    });
  });

  it.each([
    [{ code: "42501", message: "You do not have permission to record leave." }, 403],
    [{ code: "P0002", message: "Tutor not found." }, 404],
    [{ code: "23514", message: "Leave must end after it starts." }, 422],
    [{ code: "23505", message: "duplicate key value violates" }, 409],
    [{ code: "XX000", message: "unexpected" }, 500],
  ])("maps record error %j to status %i", async (error, status) => {
    const db = makeDb({ error });
    expect((await invoke(db, VALID_BODY)).status).toBe(status);
  });
});
