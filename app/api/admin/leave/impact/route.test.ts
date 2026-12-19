import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/admin/leave/impact/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { makeAuthResult } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);
const TUTOR_ID = "55555555-5555-4555-8555-555555555555";
const STARTS_AT = "2030-06-15T00:00:00.000Z";
const ENDS_AT = "2030-06-16T00:00:00.000Z";

function makeDb(result: { data?: unknown; error?: { code?: string; message: string } } = {}) {
  const rpc = vi.fn().mockResolvedValue({
    data: result.data ?? { session_count: 0, affected_count: 0, sessions: [] },
    error: result.error ?? null,
  });
  return { rpc };
}

async function invoke(
  db: ReturnType<typeof makeDb>,
  query: Record<string, string | undefined>,
  auth = true,
) {
  if (!auth) {
    mockedRequireApiContext.mockResolvedValue({
      context: null,
      response: jsonError("unauthenticated", "Sign in to continue.", 401),
    });
  } else {
    mockedRequireApiContext.mockResolvedValue(
      makeAuthResult({ supabase: db, roles: ["coordinator"] }),
    );
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, value);
  }
  return GET(
    new Request(`http://localhost:3000/api/admin/leave/impact?${params.toString()}`),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/admin/leave/impact", () => {
  it("returns the authenticated error and validates every required parameter", async () => {
    const db = makeDb();
    expect(
      (await invoke(db, { tutorId: TUTOR_ID, startsAt: STARTS_AT, endsAt: ENDS_AT }, false))
        .status,
    ).toBe(401);
    expect((await invoke(db, { startsAt: STARTS_AT, endsAt: ENDS_AT })).status).toBe(422);
    expect(
      (await invoke(db, { tutorId: "bad", startsAt: STARTS_AT, endsAt: ENDS_AT })).status,
    ).toBe(422);
    expect((await invoke(db, { tutorId: TUTOR_ID, endsAt: ENDS_AT })).status).toBe(422);
    expect((await invoke(db, { tutorId: TUTOR_ID, startsAt: STARTS_AT })).status).toBe(422);
    expect(
      (
        await invoke(db, {
          tutorId: TUTOR_ID,
          startsAt: "not-a-date",
          endsAt: ENDS_AT,
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await invoke(db, {
          tutorId: TUTOR_ID,
          startsAt: STARTS_AT,
          endsAt: "not-a-date",
        })
      ).status,
    ).toBe(422);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("passes the validated range to get_leave_impact and returns the preview", async () => {
    const impact = {
      session_count: 2,
      affected_count: 1,
      sessions: [{ id: "session-1" }],
    };
    const db = makeDb({ data: impact });
    const response = await invoke(db, {
      tutorId: TUTOR_ID,
      startsAt: STARTS_AT,
      endsAt: ENDS_AT,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { impact } });
    expect(db.rpc).toHaveBeenCalledWith("get_leave_impact", {
      p_tutor_id: TUTOR_ID,
      p_starts_at: STARTS_AT,
      p_ends_at: ENDS_AT,
    });
  });

  it.each([
    [{ code: "42501", message: "You do not have permission to review leave." }, 403],
    [{ code: "P0002", message: "Tutor not found." }, 404],
    [{ code: "22023", message: "Leave must end after it starts." }, 422],
    [{ code: "XX000", message: "unexpected" }, 500],
  ])("maps RPC error %j to status %i", async (error, status) => {
    const db = makeDb({ error });
    const response = await invoke(db, {
      tutorId: TUTOR_ID,
      startsAt: STARTS_AT,
      endsAt: ENDS_AT,
    });
    expect(response.status).toBe(status);
  });
});
