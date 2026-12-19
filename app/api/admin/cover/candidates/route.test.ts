import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/admin/cover/candidates/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { makeAuthResult } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);
const CONSULTATION_ID = "bbbbbbbb-0000-4000-8000-000000000006";

function makeDb(result: { data?: unknown; error?: { code?: string; message: string } } = {}) {
  const rpc = vi.fn().mockResolvedValue({
    data:
      result.data !== undefined
        ? result.data
        : [{ tutor_id: "t1", display_name: "Tutor", eligible: true, unavailable_reason: null }],
    error: result.error ?? null,
  });
  return { rpc };
}

async function invoke(
  db: ReturnType<typeof makeDb>,
  consultationId: string | undefined,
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
  const query = consultationId === undefined ? "" : `?consultationId=${consultationId}`;
  return GET(new Request(`http://localhost:3000/api/admin/cover/candidates${query}`));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/admin/cover/candidates", () => {
  it("guards auth and the consultation id before querying candidates", async () => {
    const db = makeDb();
    expect((await invoke(db, CONSULTATION_ID, false)).status).toBe(401);
    expect((await invoke(db, undefined)).status).toBe(422);
    expect((await invoke(db, "not-a-uuid")).status).toBe(422);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("returns candidates and treats an empty RPC result as an empty list", async () => {
    const db = makeDb();
    const response = await invoke(db, CONSULTATION_ID);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      data: {
        candidates: [
          { tutor_id: "t1", display_name: "Tutor", eligible: true, unavailable_reason: null },
        ],
      },
    });
    expect(db.rpc).toHaveBeenCalledWith("get_reassignment_candidates", {
      p_consultation_id: CONSULTATION_ID,
    });

    const emptyDb = makeDb({ data: null });
    const emptyResponse = await invoke(emptyDb, CONSULTATION_ID);
    expect(await emptyResponse.json()).toEqual({ data: { candidates: [] } });
  });

  it.each([
    [{ code: "42501", message: "You do not have permission." }, 403],
    [{ code: "P0002", message: "Consultation not found." }, 404],
    [{ code: "XX000", message: "unexpected" }, 500],
  ])("maps RPC error %j to status %i", async (error, status) => {
    const db = makeDb({ error });
    const response = await invoke(db, CONSULTATION_ID);
    expect(response.status).toBe(status);
  });
});
