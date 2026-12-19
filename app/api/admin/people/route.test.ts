import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PATCH } from "@/app/api/admin/people/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { makeAuthResult } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);
const USER_ID = "22222222-2222-4222-8222-222222222222";
const PERSON = {
  id: USER_ID,
  email: "leo.williams@example.com",
  display_name: "Leo Williams",
  roles: ["student"],
  tutor_active: null,
  is_last_admin: false,
  future_sessions_count: 0,
};

type RpcCall = { fn: string; args: Record<string, unknown> };

function makeDb(
  options: {
    allow?: boolean;
    error?: { code?: string; message: string };
    readError?: { code?: string; message: string };
    person?: unknown;
  } = {},
) {
  const rpcCalls: RpcCall[] = [];
  const client = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
      rpcCalls.push({ fn, args });
      if (fn === "consume_rate_limit") return { data: options.allow ?? true, error: null };
      if (fn === "admin_get_person") {
        return options.readError
          ? { data: null, error: options.readError }
          : { data: options.person ?? PERSON, error: null };
      }
      if (options.error) return { data: null, error: options.error };
      return { data: null, error: null };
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
      makeAuthResult({ supabase: db.client, roles: ["admin"] }),
    );
  }
  return PATCH(
    new Request("http://localhost:3000/api/admin/people", {
      method: "PATCH",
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

describe("PATCH /api/admin/people", () => {
  it("guards auth, origin, body and schema before changing people", async () => {
    const db = makeDb();
    expect((await invoke(db, { action: "set_tutor_active", userId: USER_ID, active: false }, { auth: false })).status).toBe(401);
    expect(
      (
        await invoke(
          db,
          { action: "set_tutor_active", userId: USER_ID, active: false },
          { headers: { Origin: "https://evil.example" } },
        )
      ).status,
    ).toBe(403);
    expect((await invoke(db, {}, { raw: "{" })).status).toBe(400);
    expect(
      (
        await invoke(
          db,
          { action: "set_tutor_active", userId: USER_ID, active: false },
          { headers: { "Content-Type": "text/plain" } },
        )
      ).status,
    ).toBe(415);
    expect((await invoke(db, { action: "delete_person", userId: USER_ID })).status).toBe(422);
    expect((await invoke(db, { action: "grant_role", userId: "bad", role: "tutor" })).status).toBe(422);
    expect((await invoke(db, { action: "grant_role", userId: USER_ID, role: "" })).status).toBe(422);
    expect((await invoke(db, { action: "set_display_name", userId: USER_ID, displayName: "   " })).status).toBe(422);
    expect((await invoke(db, { action: "set_tutor_active", userId: USER_ID, active: "no" })).status).toBe(422);
    expect(
      db.rpcCalls.filter((call) => call.fn !== "consume_rate_limit"),
    ).toEqual([]);
  });

  it("returns 429 when the person_manage quota is exhausted", async () => {
    const db = makeDb({ allow: false });
    const response = await invoke(db, { action: "grant_role", userId: USER_ID, role: "tutor" });
    expect(response.status).toBe(429);
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "person_manage" } },
    ]);
  });

  it("maps every action to its RPC and returns the refreshed person", async () => {
    const cases: Array<{
      body: Record<string, unknown>;
      fn: string;
      args: Record<string, unknown>;
    }> = [
      {
        body: { action: "grant_role", userId: USER_ID, role: "coordinator" },
        fn: "grant_role",
        args: { p_user_id: USER_ID, p_role_code: "coordinator" },
      },
      {
        body: { action: "revoke_role", userId: USER_ID, role: "coordinator" },
        fn: "revoke_role",
        args: { p_user_id: USER_ID, p_role_code: "coordinator" },
      },
      {
        body: { action: "set_tutor_active", userId: USER_ID, active: false },
        fn: "admin_set_tutor_active",
        args: { p_user_id: USER_ID, p_active: false },
      },
      {
        body: { action: "set_display_name", userId: USER_ID, displayName: "  Leo W.  " },
        fn: "admin_set_display_name",
        args: { p_user_id: USER_ID, p_display_name: "Leo W." },
      },
    ];

    for (const testCase of cases) {
      const db = makeDb();
      const response = await invoke(db, testCase.body);
      expect(response.status, testCase.fn).toBe(200);
      expect(await response.json()).toEqual({ data: { person: PERSON } });
      expect(db.rpcCalls.slice(1)).toEqual([
        { fn: testCase.fn, args: testCase.args },
        { fn: "admin_get_person", args: { p_user_id: USER_ID } },
      ]);
    }
  });

  it("still succeeds when the follow-up person read fails", async () => {
    const db = makeDb({ readError: { code: "PGRST000", message: "read failed" } });
    const response = await invoke(db, { action: "grant_role", userId: USER_ID, role: "tutor" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { person: null } });
  });

  it.each([
    [{ code: "42501", message: "You do not have permission to manage roles." }, 403],
    [{ code: "P0002", message: "User not found." }, 404],
    [{ code: "23514", message: "Cannot remove the last admin." }, 422],
    [{ code: "XX000", message: "unexpected" }, 500],
  ])("maps mutation error %j to status %i", async (error, status) => {
    const db = makeDb({ error });
    const response = await invoke(db, { action: "revoke_role", userId: USER_ID, role: "admin" });
    expect(response.status).toBe(status);
    expect(db.rpcCalls.some((call) => call.fn === "admin_get_person")).toBe(false);
  });
});
