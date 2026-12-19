import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/admin/feedback/export/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { ADMIN_ID, makeAuthResult, makeUser } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);
const URL = "http://localhost:3000/api/admin/feedback/export";

type RpcCall = { fn: string; args: Record<string, unknown> };

const ANALYTICS = {
  period_days: 90,
  time_zone: "Australia/Melbourne",
  generated_at: "2026-12-19T00:00:00.000Z",
  eligible_count: 10,
  response_count: 8,
  suppressed: false,
  by_tutor: [
    {
      tutor_id: "55555555-5555-4555-8555-555555555555",
      tutor_name: "Priya Nair",
      eligible_count: 6,
      response_count: 5,
      suppressed: false,
      outcomes: { solved: 3, partly: 1, not_solved: 1 },
      active_follow_ups: 1,
    },
    {
      tutor_id: "66666666-6666-4666-8666-666666666666",
      tutor_name: "=Sam Taylor",
      eligible_count: 4,
      response_count: 3,
      suppressed: true,
      outcomes: null,
      active_follow_ups: 0,
    },
  ],
};

function makeDb(options: { data?: unknown; error?: { code?: string; message: string } } = {}) {
  const rpcCalls: RpcCall[] = [];
  return {
    rpcCalls,
    client: {
      rpc: vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
        rpcCalls.push({ fn, args });
        return options.error
          ? { data: null, error: options.error }
          : { data: options.data ?? ANALYTICS, error: null };
      }),
    },
  };
}

function invoke(
  db: ReturnType<typeof makeDb>,
  url = URL,
  options: { roles?: ("student" | "admin" | "coordinator" | "tutor")[]; auth?: boolean } = {},
) {
  if (options.auth === false) {
    mockedRequireApiContext.mockResolvedValue({
      context: null,
      response: jsonError("unauthenticated", "Sign in to continue.", 401),
    });
  } else {
    const roles = options.roles ?? ["admin"];
    mockedRequireApiContext.mockResolvedValue(
      makeAuthResult({
        supabase: db.client,
        roles,
        user:
          roles.includes("admin")
            ? makeUser("admin@contour.example", ADMIN_ID)
            : makeUser("mia.chen@example.com"),
      }),
    );
  }
  return GET(new Request(url));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/admin/feedback/export", () => {
  it("requires authentication and feedback.analytics.read", async () => {
    const db = makeDb();
    expect((await invoke(db, URL, { auth: false })).status).toBe(401);

    const student = await invoke(db, URL, { roles: ["student"] });
    expect(student.status).toBe(403);
    expect((await student.json()).error.code).toBe("forbidden");
    expect(db.rpcCalls).toEqual([]);
  });

  it("rejects a malformed tutorId", async () => {
    const db = makeDb();
    const response = await invoke(db, `${URL}?tutorId=not-a-uuid`);
    expect(response.status).toBe(422);
    expect(db.rpcCalls).toEqual([]);
  });

  it("exports the aggregate CSV with suppressed cells left blank and no comments or student data", async () => {
    const db = makeDb();
    const response = await invoke(
      db,
      `${URL}?days=30&tutorId=55555555-5555-4555-8555-555555555555`,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="feedback-summary-30d-tutor.csv"',
    );
    const text = await response.text();
    const lines = text.trim().split(/\r\n/);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('"generated_at","period_days","time_zone","tutor"');
    expect(lines[1]).toContain('"Priya Nair","55555555-5555-4555-8555-555555555555","6","5","83.3","false","3","1","1","1"');
    expect(lines[2]).toContain(`"'=Sam Taylor"`);
    expect(lines[2]).toContain('"4","3","75","true","","","","0"');
    expect(text).not.toContain("Still confused");
    expect(text).not.toContain("student_email");
    expect(db.rpcCalls).toEqual([
      {
        fn: "get_feedback_analytics",
        args: {
          p_days: 30,
          p_tutor_id: "55555555-5555-4555-8555-555555555555",
        },
      },
    ]);
  });

  it("maps RPC errors", async () => {
    const db = makeDb({ error: { code: "XX000", message: "boom" } });
    const response = await invoke(db);
    expect(response.status).toBe(500);
    expect((await response.json()).error.code).toBe("internal_error");
    expect(console.error).toHaveBeenCalled();
  });
});
