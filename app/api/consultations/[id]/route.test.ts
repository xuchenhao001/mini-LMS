import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PATCH } from "@/app/api/consultations/[id]/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import type { Consultation } from "@/lib/consultations/types";
import { createFakeConsultationsDb } from "@/tests/helpers/fake-consultations-db";
import {
  ADMIN_ID,
  CONSULTATION_ID,
  makeAuthResult,
  makeConsultation,
  makeUser,
  OTHER_STUDENT_ID,
  STUDENT_ID,
} from "@/tests/helpers/fixtures";
import {
  minNoticeMessage,
  NONEXISTENT_LOCAL_TIME_MESSAGE,
  OUTSIDE_HOURS_MESSAGE,
  OVERLAP_MESSAGE,
  PAST_SCHEDULE_MESSAGE,
} from "@/lib/scheduling/policy";
import { FUTURE_TIME_ZONE } from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);
const NOW_ISO = "2030-06-15T00:00:00.000Z";

function authenticate(
  db: ReturnType<typeof createFakeConsultationsDb>,
  options: { user?: ReturnType<typeof makeUser>; role?: "student" | "admin" } = {},
) {
  mockedRequireApiContext.mockResolvedValue(
    makeAuthResult({ supabase: db.client, ...options }),
  );
}

function patchRequest(
  body: unknown,
  options: {
    raw?: string;
    id?: string;
    headers?: Record<string, string>;
  } = {},
): Request {
  const id = options.id ?? CONSULTATION_ID;
  return new Request(`http://localhost:3000/api/consultations/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...options.headers },
    body: options.raw ?? JSON.stringify(body),
  });
}

function invokePatch(
  body: unknown,
  options: {
    raw?: string;
    id?: string;
    headers?: Record<string, string>;
  } = {},
) {
  const id = options.id ?? CONSULTATION_ID;
  return PATCH(patchRequest(body, options), {
    params: Promise.resolve({ id }),
  });
}

type ErrorBody = {
  error: {
    code: string;
    message: string;
    fieldErrors?: Record<string, string[]>;
  };
};
type SuccessBody<T> = { data: T };

async function readBody<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers();
  vi.setSystemTime(new Date(NOW_ISO));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("PATCH /api/consultations/:id — request validation", () => {
  it("returns the auth guard response and never touches the database when unauthenticated", async () => {
    mockedRequireApiContext.mockResolvedValue({
      context: null,
      response: jsonError("unauthenticated", "Sign in to continue.", 401),
    });
    const db = createFakeConsultationsDb();

    const response = await invokePatch({ status: "completed" });

    expect(response.status).toBe(401);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: { code: "unauthenticated", message: "Sign in to continue." },
    });
    expect(db.calls).toHaveLength(0);
  });

  it("rejects malformed JSON with 400 before querying", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await invokePatch(undefined, { raw: '{"status":' });

    expect(response.status).toBe(400);
    expect((await readBody<ErrorBody>(response)).error).toEqual({
      code: "bad_request",
      message: "Send a JSON body with either localStart and timeZone, or status.",
    });
    expect(db.calls).toHaveLength(0);
  });

  it.each([
    ["text/plain", "text/plain"],
    ["form encoded", "application/x-www-form-urlencoded"],
  ])("rejects a JSON body sent as %s with 415 before querying", async (_label, contentType) => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await invokePatch(
      { status: "completed" },
      { headers: { "Content-Type": contentType } },
    );

    expect(response.status).toBe(415);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "unsupported_media_type",
        message: "Send a JSON body with Content-Type: application/json.",
      },
    });
    expect(db.calls).toHaveLength(0);
  });

  it("rejects an oversized body with 413 before querying", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await invokePatch({
      status: "completed",
      padding: "x".repeat(20_000),
    });

    expect(response.status).toBe(413);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "payload_too_large",
        message: "The request body is too large.",
      },
    });
    expect(db.calls).toHaveLength(0);
  });

  it("rejects a cross-origin request with 403 before rate limiting or querying", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await invokePatch(
      { status: "completed" },
      { headers: { Origin: "https://evil.example" } },
    );

    expect(response.status).toBe(403);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "forbidden",
        message: "Cross-origin requests are not allowed.",
      },
    });
    expect(db.rpcCalls).toHaveLength(0);
    expect(db.calls).toHaveLength(0);
  });

  it("consumes the per-user update quota and returns 429 with Retry-After when it is exhausted", async () => {
    const db = createFakeConsultationsDb([makeConsultation()]);
    db.setRpcOutcome("consume_rate_limit", { data: false });
    authenticate(db);

    const response = await invokePatch({ status: "completed" });

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("300");
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "rate_limited",
        message: "Too many requests. Wait a few minutes and try again.",
      },
    });
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "consultation_update" } },
    ]);
    expect(db.calls).toHaveLength(0);
  });

  it.each(["not-a-uuid", "1; drop table consultations", "aaaaaaaa-aaaa-4aaa-8aaa"])(
    "returns 404 for malformed consultation id %s without querying",
    async (id) => {
      const db = createFakeConsultationsDb();
      authenticate(db);

      const response = await invokePatch({ status: "completed" }, { id });

      expect(response.status).toBe(404);
      expect(await readBody<ErrorBody>(response)).toEqual({
        error: { code: "not_found", message: "Consultation not found." },
      });
      expect(db.calls).toHaveLength(0);
    },
  );

  it.each([
    ["an empty object", {}],
    [
      "both localStart/timeZone and status",
      {
        localStart: "2030-06-16T09:30",
        timeZone: "Australia/Melbourne",
        status: "completed",
      },
    ],
    ["an unknown status", { status: "archived" }],
    ["an explicit null", { status: null }],
    ["extra fields", { status: "completed", student_id: OTHER_STUDENT_ID }],
    ["only localStart", { localStart: "2030-06-16T09:30" }],
    ["only timeZone", { timeZone: "Australia/Melbourne" }],
    ["legacy scheduledAt", { scheduledAt: "2030-06-16T10:00:00.000Z" }],
    [
      "an invalid time zone",
      { localStart: "2030-06-16T09:30", timeZone: "Not/AZone" },
    ],
  ])("rejects %s with 422 and does not query", async (_label, body) => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await invokePatch(body);

    expect(response.status).toBe(422);
    expect((await readBody<ErrorBody>(response)).error.code).toBe("validation_error");
    expect(db.calls).toHaveLength(0);
  });

  it("explains that exactly one of localStart/timeZone or status is required", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const empty = await readBody<ErrorBody>(await invokePatch({}));
    const both = await readBody<ErrorBody>(
      await invokePatch({
        localStart: "2030-06-16T09:30",
        timeZone: FUTURE_TIME_ZONE,
        status: "completed",
      }),
    );

    expect(empty.error.fieldErrors?.localStart).toEqual([
      "Send either localStart and timeZone, or status.",
    ]);
    expect(both.error.fieldErrors?.localStart).toEqual([
      "Send either localStart and timeZone, or status.",
    ]);
  });

  it("rejects a nonexistent daylight-saving local time before querying", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await invokePatch({
      localStart: "2030-10-06T02:30",
      timeZone: FUTURE_TIME_ZONE,
    });

    expect(response.status).toBe(422);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "validation_error",
        message: NONEXISTENT_LOCAL_TIME_MESSAGE,
        fieldErrors: { localStart: [NONEXISTENT_LOCAL_TIME_MESSAGE] },
      },
    });
    expect(db.calls).toHaveLength(0);
  });

  it.each([
    ["in the past", "2030-06-15T09:59"],
    ["exactly now", "2030-06-15T10:00"],
  ])("rejects a reschedule %s with 422 before querying", async (_label, localStart) => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await invokePatch({
      localStart,
      timeZone: FUTURE_TIME_ZONE,
    });
    const body = await readBody<ErrorBody>(response);

    expect(response.status).toBe(422);
    expect(body.error).toEqual({
      code: "validation_error",
      message: "Choose a date and time in the future.",
      fieldErrors: {
        scheduledAt: ["Choose a date and time in the future."],
      },
    });
    expect(db.calls).toHaveLength(0);
  });

  it("enforces minimum notice on reschedule and accepts the exact boundary", async () => {
    const db = createFakeConsultationsDb([makeConsultation()]);
    authenticate(db);

    const tooSoon = await invokePatch({
      localStart: "2030-06-15T10:59",
      timeZone: FUTURE_TIME_ZONE,
    });
    expect(tooSoon.status).toBe(422);
    expect((await readBody<ErrorBody>(tooSoon)).error).toEqual({
      code: "validation_error",
      message: minNoticeMessage(60),
      fieldErrors: { scheduledAt: [minNoticeMessage(60)] },
    });
    expect(db.calls).toHaveLength(0);

    const response = await invokePatch({
      localStart: "2030-06-15T11:00",
      timeZone: FUTURE_TIME_ZONE,
    });

    expect(response.status).toBe(200);
    expect(db.calls).toHaveLength(2);
  });

  it("re-validates opening hours against the stored duration when it differs from the default", async () => {
    const db = createFakeConsultationsDb([
      makeConsultation({
        duration_minutes: 120,
        scheduled_at: "2030-06-15T00:00:00.000Z",
      }),
    ]);
    authenticate(db);

    // 19:00 + default 60 minutes fits before 20:00, but the stored booking is 120 minutes.
    const response = await invokePatch({
      localStart: "2030-06-15T19:00",
      timeZone: FUTURE_TIME_ZONE,
    });

    expect(response.status).toBe(422);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "validation_error",
        message: OUTSIDE_HOURS_MESSAGE,
        fieldErrors: { scheduledAt: [OUTSIDE_HOURS_MESSAGE] },
      },
    });
    expect(db.calls.filter((call) => call.operation === "update")).toHaveLength(0);
    expect(db.calls).toHaveLength(1);
  });
});

describe("PATCH /api/consultations/:id — lookup and authorization", () => {
  it("returns 500 when the lookup query fails", async () => {
    const db = createFakeConsultationsDb([makeConsultation()]);
    db.errors.lookup = { message: "lookup failed" };
    authenticate(db);

    const response = await invokePatch({ status: "completed" });

    expect(response.status).toBe(500);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "internal_error",
        message: "Could not load the consultation. Try again.",
      },
    });
    expect(console.error).toHaveBeenCalledWith(
      "PATCH consultation lookup failed:",
      "lookup failed",
    );
    expect(db.calls).toHaveLength(1);
  });

  it("returns 404 when the row does not exist or is hidden by RLS", async () => {
    const db = createFakeConsultationsDb([]);
    authenticate(db);

    const response = await invokePatch({ status: "completed" });

    expect(response.status).toBe(404);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: { code: "not_found", message: "Consultation not found." },
    });
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]).toMatchObject({
      operation: "select",
      selectColumns: "id, student_id, status, duration_minutes",
      cardinality: "maybeSingle",
      filters: [{ column: "id", op: "eq", value: CONSULTATION_ID }],
    });
  });

  it("returns 403 and does not update when an admin targets another student's row", async () => {
    const db = createFakeConsultationsDb([
      makeConsultation({ student_id: STUDENT_ID }),
    ]);
    authenticate(db, {
      user: makeUser("admin@contour.example", ADMIN_ID),
      role: "admin",
    });

    const response = await invokePatch({ status: "cancelled" });

    expect(response.status).toBe(403);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "forbidden",
        message: "Only the student who booked this consultation can change it.",
      },
    });
    expect(db.calls.map((call) => call.operation)).toEqual(["select"]);
  });

  it("returns 403 when a student targets a row owned by someone else (if RLS were bypassed)", async () => {
    const db = createFakeConsultationsDb([
      makeConsultation({ student_id: OTHER_STUDENT_ID }),
    ]);
    authenticate(db);

    const response = await invokePatch({ status: "completed" });

    expect(response.status).toBe(403);
    expect(db.calls.map((call) => call.operation)).toEqual(["select"]);
  });

  it("returns 409 for a cancelled consultation without attempting an update", async () => {
    const db = createFakeConsultationsDb([
      makeConsultation({ status: "cancelled" }),
    ]);
    authenticate(db);

    for (const body of [
      { status: "scheduled" },
      { status: "completed" },
      { localStart: "2030-07-01T09:30", timeZone: FUTURE_TIME_ZONE },
    ]) {
      const response = await invokePatch(body);
      expect(response.status).toBe(409);
      expect(await readBody<ErrorBody>(response)).toEqual({
        error: {
          code: "conflict",
          message:
            "Cancelled consultations cannot be changed. Book a new consultation instead.",
        },
      });
    }
    // Only the three lookup selects; no update call was made.
    expect(db.calls.map((call) => call.operation)).toEqual([
      "select",
      "select",
      "select",
    ]);
  });
});

describe("PATCH /api/consultations/:id — updates", () => {
  it("marks a scheduled consultation complete and scopes the update to the owner and active row", async () => {
    const db = createFakeConsultationsDb([
      makeConsultation({ status: "scheduled" }),
    ]);
    authenticate(db);

    const response = await invokePatch({ status: "completed" });
    const body = await readBody<SuccessBody<Consultation>>(response);

    expect(response.status).toBe(200);
    expect(body.data.status).toBe("completed");
    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );

    const updateCall = db.calls.find((call) => call.operation === "update");
    expect(updateCall).toMatchObject({
      payload: { status: "completed" },
      cardinality: "maybeSingle",
      selectColumns: "*",
      filters: [
        { column: "id", op: "eq", value: CONSULTATION_ID },
        { column: "student_id", op: "eq", value: STUDENT_ID },
        { column: "status", op: "neq", value: "cancelled" },
      ],
    });
  });

  it("supports the full complete → incomplete → cancel lifecycle and refuses changes after cancellation", async () => {
    const db = createFakeConsultationsDb([
      makeConsultation({ status: "scheduled" }),
    ]);
    authenticate(db);

    const completed = await invokePatch({ status: "completed" });
    expect(completed.status).toBe(200);
    expect(
      (await readBody<SuccessBody<Consultation>>(completed)).data.status,
    ).toBe("completed");

    const incomplete = await invokePatch({ status: "scheduled" });
    expect(incomplete.status).toBe(200);
    expect(
      (await readBody<SuccessBody<Consultation>>(incomplete)).data.status,
    ).toBe("scheduled");

    const cancelled = await invokePatch({ status: "cancelled" });
    expect(cancelled.status).toBe(200);
    expect(
      (await readBody<SuccessBody<Consultation>>(cancelled)).data.status,
    ).toBe("cancelled");

    const afterCancel = await invokePatch({ status: "scheduled" });
    expect(afterCancel.status).toBe(409);
  });

  it("reschedules a completed consultation in the booking timezone and reopens it as scheduled", async () => {
    const db = createFakeConsultationsDb([
      makeConsultation({
        status: "completed",
        scheduled_at: "2030-05-01T10:00:00.000Z",
      }),
    ]);
    authenticate(db);

    const response = await invokePatch({
      localStart: "2030-06-20T09:30",
      timeZone: FUTURE_TIME_ZONE,
    });
    const body = await readBody<SuccessBody<Consultation>>(response);

    expect(response.status).toBe(200);
    expect(body.data.status).toBe("scheduled");
    expect(body.data.scheduled_at).toBe("2030-06-19T23:30:00.000Z");

    const updateCall = db.calls.find((call) => call.operation === "update");
    expect(updateCall?.payload).toEqual({
      scheduled_at: "2030-06-19T23:30:00.000Z",
      time_zone: "Australia/Melbourne",
      status: "scheduled",
    });
    expect(updateCall?.filters).toEqual([
      { column: "id", op: "eq", value: CONSULTATION_ID },
      { column: "student_id", op: "eq", value: STUDENT_ID },
      { column: "status", op: "neq", value: "cancelled" },
    ]);
  });

  it("lets a student update their own booking when they happen to have the admin role", async () => {
    const db = createFakeConsultationsDb([
      makeConsultation({ student_id: STUDENT_ID }),
    ]);
    authenticate(db, {
      user: makeUser("admin@contour.example", ADMIN_ID),
      role: "admin",
    });
    // Own the row by making the admin the student_id for this case.
    db.rows[0].student_id = ADMIN_ID;

    const response = await invokePatch({ status: "completed" });

    expect(response.status).toBe(200);
    expect(db.calls.find((call) => call.operation === "update")?.payload).toEqual({
      status: "completed",
    });
  });

  it("returns 500 and logs when the update query fails", async () => {
    const db = createFakeConsultationsDb([makeConsultation()]);
    db.errors.update = { message: "deadlock detected" };
    authenticate(db);

    const response = await invokePatch({ status: "completed" });

    expect(response.status).toBe(500);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "internal_error",
        message: "Could not update the consultation. Try again.",
      },
    });
    expect(console.error).toHaveBeenCalledWith(
      "PATCH consultation update failed:",
      "deadlock detected",
    );
  });

  it("maps the database future-time trigger violation on reschedule to a scheduledAt field error", async () => {
    const db = createFakeConsultationsDb([makeConsultation()]);
    db.errors.update = {
      code: "23514",
      message: "Choose a date and time in the future.",
    };
    authenticate(db);

    const response = await invokePatch({
      localStart: "2030-06-20T09:30",
      timeZone: FUTURE_TIME_ZONE,
    });

    expect(response.status).toBe(422);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "validation_error",
        message: PAST_SCHEDULE_MESSAGE,
        fieldErrors: { scheduledAt: [PAST_SCHEDULE_MESSAGE] },
      },
    });
  });

  it("maps the database overlap exclusion violation to a 409 conflict field error", async () => {
    const db = createFakeConsultationsDb([makeConsultation()]);
    db.errors.update = {
      code: "23P01",
      message: "You already have a consultation at that time.",
    };
    authenticate(db);

    const response = await invokePatch({
      localStart: "2030-06-20T09:30",
      timeZone: FUTURE_TIME_ZONE,
    });

    expect(response.status).toBe(409);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "conflict",
        message: OVERLAP_MESSAGE,
        fieldErrors: { scheduledAt: [OVERLAP_MESSAGE] },
      },
    });
  });

  it("maps any other check-constraint violation (23514) on update to a generic 422", async () => {
    const db = createFakeConsultationsDb([makeConsultation()]);
    db.errors.update = { code: "23514", message: "check constraint violated" };
    authenticate(db);

    const response = await invokePatch({ status: "completed" });

    expect(response.status).toBe(422);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "validation_error",
        message: "Check the consultation details and try again.",
      },
    });
  });

  it("returns 409 when the conditional update matches no rows (race/RLS refusal)", async () => {
    const db = createFakeConsultationsDb([makeConsultation()]);
    db.forceEmptyUpdate();
    authenticate(db);

    const response = await invokePatch({ status: "completed" });

    expect(response.status).toBe(409);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "conflict",
        message:
          "This consultation can no longer be changed. Refresh the page and try again.",
      },
    });
    expect(db.calls.map((call) => call.operation)).toEqual(["select", "update"]);
  });
});
