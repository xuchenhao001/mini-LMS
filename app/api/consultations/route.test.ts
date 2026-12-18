import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "@/app/api/consultations/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import type { Consultation, PaginationMeta } from "@/lib/consultations/types";
import {
  DEFAULT_CONSULTATIONS_PAGE_SIZE,
  MAX_CONSULTATIONS_PAGE_SIZE,
} from "@/lib/consultations/validation";
import {
  minNoticeMessage,
  NONEXISTENT_LOCAL_TIME_MESSAGE,
  OVERLAP_MESSAGE,
  PAST_SCHEDULE_MESSAGE,
} from "@/lib/scheduling/policy";
import { createFakeConsultationsDb } from "@/tests/helpers/fake-consultations-db";
import {
  CONSULTATION_ID,
  FUTURE_ISO,
  FUTURE_LOCAL_START,
  FUTURE_TIME_ZONE,
  makeAuthResult,
  makeConsultation,
  makeUser,
  STUDENT_ID,
} from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);

const URL = "http://localhost:3000/api/consultations";

function authenticate(
  db: ReturnType<typeof createFakeConsultationsDb>,
  options: { email?: string | null; role?: "student" | "admin" } = {},
) {
  mockedRequireApiContext.mockResolvedValue(
    makeAuthResult({ supabase: db.client, ...options }),
  );
}

function mockUnauthenticated() {
  mockedRequireApiContext.mockResolvedValue({
    context: null,
    response: jsonError("unauthenticated", "Sign in to continue.", 401),
  });
}

function getRequest(query = ""): Request {
  return new Request(`${URL}${query}`, { method: "GET" });
}

function postRequest(
  body: unknown,
  raw?: string,
  headers: Record<string, string> = {},
): Request {
  return new Request(URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: raw ?? JSON.stringify(body),
  });
}

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    firstName: "Mia",
    lastName: "Chen",
    reason: "Maths Methods 1/2 — calculus and SAC preparation.",
    localStart: FUTURE_LOCAL_START,
    timeZone: FUTURE_TIME_ZONE,
    ...overrides,
  };
}

type ErrorBody = {
  error: {
    code: string;
    message: string;
    fieldErrors?: Record<string, string[]>;
  };
};
type SuccessBody<T> = { data: T };
type PaginatedBody<T> = { data: T; pagination: PaginationMeta };

async function readBody<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2030-01-01T00:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("GET /api/consultations", () => {
  it("returns the auth guard response and does not query when unauthenticated", async () => {
    mockUnauthenticated();
    const db = createFakeConsultationsDb();

    const response = await GET(getRequest());

    expect(response.status).toBe(401);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: { code: "unauthenticated", message: "Sign in to continue." },
    });
    expect(db.calls).toHaveLength(0);
    expect(mockedRequireApiContext).toHaveBeenCalledTimes(1);
  });

  it("returns the first page of visible consultations ordered by scheduled time with pagination meta and no-store headers", async () => {
    const earlier = makeConsultation({
      id: CONSULTATION_ID,
      scheduled_at: "2030-06-10T10:00:00.000Z",
    });
    const later = makeConsultation({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      scheduled_at: "2030-06-20T10:00:00.000Z",
      status: "completed",
    });
    const db = createFakeConsultationsDb([later, earlier]);
    authenticate(db);

    const response = await GET(getRequest());
    const body = await readBody<PaginatedBody<Consultation[]>>(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );
    expect(response.headers.get("vary")).toBe("Cookie");
    expect(body.data.map((row) => row.id)).toEqual([
      CONSULTATION_ID,
      later.id,
    ]);
    expect(body.pagination).toEqual({
      limit: DEFAULT_CONSULTATIONS_PAGE_SIZE,
      offset: 0,
      total: 2,
      hasMore: false,
    });
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]).toMatchObject({
      operation: "select",
      selectColumns: "*",
      countRequested: "exact",
      orders: [
        { column: "scheduled_at", ascending: true },
        { column: "id", ascending: true },
      ],
      range: { from: 0, to: DEFAULT_CONSULTATIONS_PAGE_SIZE - 1 },
      cardinality: "many",
    });
  });

  it("returns an empty first page when there are no visible rows", async () => {
    const db = createFakeConsultationsDb([]);
    authenticate(db);

    const response = await GET(getRequest());

    expect(response.status).toBe(200);
    expect(await readBody<PaginatedBody<Consultation[]>>(response)).toEqual({
      data: [],
      pagination: {
        limit: DEFAULT_CONSULTATIONS_PAGE_SIZE,
        offset: 0,
        total: 0,
        hasMore: false,
      },
    });
  });

  it("paginates with limit and offset while reporting the total across all pages", async () => {
    const rows = Array.from({ length: 5 }, (_, index) =>
      makeConsultation({
        id: `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb${index}`,
        scheduled_at: `2030-06-1${index}T10:00:00.000Z`,
      }),
    );
    const db = createFakeConsultationsDb(rows);
    authenticate(db);

    const middle = await GET(getRequest("?limit=2&offset=1"));
    const middleBody = await readBody<PaginatedBody<Consultation[]>>(middle);

    expect(middle.status).toBe(200);
    expect(middleBody.data.map((row) => row.id)).toEqual([
      rows[1].id,
      rows[2].id,
    ]);
    expect(middleBody.pagination).toEqual({
      limit: 2,
      offset: 1,
      total: 5,
      hasMore: true,
    });
    expect(db.calls[0].range).toEqual({ from: 1, to: 2 });

    const last = await GET(getRequest("?limit=2&offset=4"));
    const lastBody = await readBody<PaginatedBody<Consultation[]>>(last);
    expect(lastBody.data.map((row) => row.id)).toEqual([rows[4].id]);
    expect(lastBody.pagination).toEqual({
      limit: 2,
      offset: 4,
      total: 5,
      hasMore: false,
    });

    const pastEnd = await GET(getRequest("?limit=2&offset=10"));
    const pastEndBody = await readBody<PaginatedBody<Consultation[]>>(pastEnd);
    expect(pastEndBody.data).toEqual([]);
    expect(pastEndBody.pagination).toEqual({
      limit: 2,
      offset: 10,
      total: 5,
      hasMore: false,
    });
  });

  it("accepts the maximum page size boundary", async () => {
    const db = createFakeConsultationsDb([]);
    authenticate(db);

    const response = await GET(getRequest(`?limit=${MAX_CONSULTATIONS_PAGE_SIZE}`));

    expect(response.status).toBe(200);
    expect((await readBody<PaginatedBody<Consultation[]>>(response)).pagination.limit).toBe(
      MAX_CONSULTATIONS_PAGE_SIZE,
    );
    expect(db.calls[0].range).toEqual({
      from: 0,
      to: MAX_CONSULTATIONS_PAGE_SIZE - 1,
    });
  });

  it.each([
    ["limit=0", "limit"],
    ["limit=101", "limit"],
    ["limit=abc", "limit"],
    ["limit=2.5", "limit"],
    ["limit=-1", "limit"],
    ["offset=-1", "offset"],
    ["offset=abc", "offset"],
    ["offset=100001", "offset"],
  ])("rejects invalid pagination query ?%s with 422 and does not query", async (query, field) => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await GET(getRequest(`?${query}`));
    const body = await readBody<ErrorBody>(response);

    expect(response.status).toBe(422);
    expect(body.error.code).toBe("validation_error");
    expect(body.error.fieldErrors).toHaveProperty(field);
    expect(db.calls).toHaveLength(0);
  });

  it("treats empty limit and offset query values as absent and uses the defaults", async () => {
    const db = createFakeConsultationsDb([]);
    authenticate(db);

    const response = await GET(getRequest("?limit=&offset="));
    const body = await readBody<PaginatedBody<Consultation[]>>(response);

    expect(response.status).toBe(200);
    expect(body.pagination).toEqual({
      limit: DEFAULT_CONSULTATIONS_PAGE_SIZE,
      offset: 0,
      total: 0,
      hasMore: false,
    });
    expect(db.calls[0].range).toEqual({
      from: 0,
      to: DEFAULT_CONSULTATIONS_PAGE_SIZE - 1,
    });
  });

  it("returns an empty page with the real total when the offset is past the end (PostgREST 416 fallback)", async () => {
    const rows = [
      makeConsultation({
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
        scheduled_at: "2030-06-11T10:00:00.000Z",
      }),
      makeConsultation({
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
        scheduled_at: "2030-06-12T10:00:00.000Z",
      }),
    ];
    const db = createFakeConsultationsDb(rows);
    authenticate(db);

    const response = await GET(getRequest("?limit=2&offset=2"));
    const body = await readBody<PaginatedBody<Consultation[]>>(response);

    expect(response.status).toBe(200);
    expect(body).toEqual({
      data: [],
      pagination: { limit: 2, offset: 2, total: 2, hasMore: false },
    });
    // First call hits the range (416 in PostgREST); the fallback is a HEAD count.
    expect(db.calls).toHaveLength(2);
    expect(db.calls[0]).toMatchObject({
      selectColumns: "*",
      range: { from: 2, to: 3 },
      countRequested: "exact",
    });
    expect(db.calls[1]).toMatchObject({
      operation: "select",
      selectColumns: "id",
      countRequested: "exact",
      headRequested: true,
    });
  });

  it("returns a generic 500 when the 416 count fallback itself fails", async () => {
    const db = createFakeConsultationsDb([
      makeConsultation({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1" }),
    ]);
    db.errors.count = { message: "count query failed" };
    authenticate(db);

    const response = await GET(getRequest("?limit=2&offset=5"));

    expect(response.status).toBe(500);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "internal_error",
        message: "Could not load consultations. Try again.",
      },
    });
    expect(console.error).toHaveBeenCalledWith(
      "GET /api/consultations count fallback failed:",
      "count query failed",
    );
  });

  it("returns a generic 500 and logs the database error when the query fails", async () => {
    const db = createFakeConsultationsDb([]);
    db.errors.select = { message: "relation does not exist" };
    authenticate(db);

    const response = await GET(getRequest());
    const body = await readBody<ErrorBody>(response);

    expect(response.status).toBe(500);
    expect(body).toEqual({
      error: {
        code: "internal_error",
        message: "Could not load consultations. Try again.",
      },
    });
    expect(JSON.stringify(body)).not.toContain("relation does not exist");
    expect(console.error).toHaveBeenCalledWith(
      "GET /api/consultations failed:",
      "relation does not exist",
    );
  });
});

describe("POST /api/consultations", () => {
  it("returns the auth guard response and never inserts when unauthenticated", async () => {
    mockUnauthenticated();
    const db = createFakeConsultationsDb();

    const response = await POST(postRequest(validBody()));

    expect(response.status).toBe(401);
    expect(db.calls).toHaveLength(0);
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("rejects malformed JSON with 400 bad_request", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(postRequest(null, '{"firstName":'));

    expect(response.status).toBe(400);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "bad_request",
        message:
          "Send a JSON body with firstName, lastName, reason, localStart and timeZone.",
      },
    });
    expect(db.calls).toHaveLength(0);
  });

  it.each([
    ["text/plain", "text/plain"],
    ["form encoded", "application/x-www-form-urlencoded"],
    ["a missing content type", ""],
  ])("rejects a JSON body sent as %s with 415 and never inserts", async (_label, contentType) => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    const headers: Record<string, string> = {};
    if (contentType) headers["Content-Type"] = contentType;
    else headers["Content-Type"] = "";

    const response = await POST(
      new Request(URL, {
        method: "POST",
        headers,
        body: JSON.stringify(validBody()),
      }),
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

  it("rejects an oversized body with 413 and never inserts", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest(validBody({ reason: "x".repeat(20_000) })),
    );

    expect(response.status).toBe(413);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "payload_too_large",
        message: "The request body is too large.",
      },
    });
    expect(db.calls).toHaveLength(0);
  });

  it("rejects a cross-origin request with 403 before rate limiting or inserting", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest(validBody(), undefined, { Origin: "https://evil.example" }),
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

  it("allows a same-origin request that carries an Origin header", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest(validBody(), undefined, { Origin: "http://localhost:3000" }),
    );

    expect(response.status).toBe(201);
    expect(db.calls).toHaveLength(1);
  });

  it("consumes the per-user create quota before handling the body", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    await POST(postRequest(validBody()));

    expect(db.rpcCalls[0]).toEqual({
      fn: "consume_rate_limit",
      args: { p_action: "consultation_create" },
    });
  });

  it("returns 429 rate_limited with Retry-After and never inserts when the quota is exhausted", async () => {
    const db = createFakeConsultationsDb();
    db.setRpcOutcome("consume_rate_limit", { data: false });
    authenticate(db);

    const response = await POST(postRequest(validBody()));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("300");
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "rate_limited",
        message: "Too many requests. Wait a few minutes and try again.",
      },
    });
    expect(db.calls).toHaveLength(0);
  });

  it("still books when the optional rate-limit check errors (fails open)", async () => {
    const db = createFakeConsultationsDb();
    db.setRpcOutcome("consume_rate_limit", {
      error: { message: "rpc unavailable" },
    });
    authenticate(db);

    const response = await POST(postRequest(validBody()));

    expect(response.status).toBe(201);
    expect(console.error).toHaveBeenCalledWith(
      "Rate limit check failed (consultation_create):",
      "rpc unavailable",
    );
    expect(db.calls).toHaveLength(1);
  });

  it.each([
    ["null", "null"],
    ["a JSON string", '"hello"'],
    ["an empty object", "{}"],
  ])("rejects %s as a validation error", async (_label, raw) => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(postRequest(undefined, raw));

    expect(response.status).toBe(422);
    expect((await readBody<ErrorBody>(response)).error.code).toBe(
      "validation_error",
    );
    expect(db.calls).toHaveLength(0);
  });

  it("reports every missing required field at once", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(postRequest({}));
    const body = await readBody<ErrorBody>(response);

    expect(response.status).toBe(422);
    expect(body.error).toMatchObject({
      code: "validation_error",
      message: "Check the highlighted fields.",
      fieldErrors: {
        firstName: ["Enter a first name."],
        lastName: ["Enter a last name."],
        reason: ["Enter a reason for the consultation."],
        localStart: ["Choose a valid date and time."],
        timeZone: ["Choose a valid time zone."],
      },
    });
    expect(db.calls).toHaveLength(0);
  });

  it("rejects blank names and reasons, overlong values, and unknown fields", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest(
        validBody({
          firstName: "   ",
          lastName: "x".repeat(81),
          reason: "   ",
          studentId: STUDENT_ID,
          status: "completed",
        }),
      ),
    );
    const body = await readBody<ErrorBody>(response);

    expect(response.status).toBe(422);
    expect(body.error.fieldErrors?.firstName).toEqual(["Enter a first name."]);
    expect(body.error.fieldErrors?.lastName?.[0]).toContain("80 characters");
    expect(body.error.fieldErrors?.reason).toEqual([
      "Enter a reason for the consultation.",
    ]);
    expect(body.error.fieldErrors).toHaveProperty("form");
    expect(db.calls).toHaveLength(0);
  });

  it("rejects a snake_case student_id or any client-supplied owner field", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest(validBody({ student_id: STUDENT_ID })),
    );

    expect(response.status).toBe(422);
    expect(db.calls).toHaveLength(0);
  });

  it("rejects a localStart that already carries an offset and invalid time zones", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const withOffset = await POST(
      postRequest(validBody({ localStart: "2030-06-15T09:30:00.000Z" })),
    );
    const withOffsetBody = await readBody<ErrorBody>(withOffset);
    expect(withOffset.status).toBe(422);
    expect(withOffsetBody.error.fieldErrors?.localStart).toEqual([
      "Choose a valid date and time.",
    ]);

    const badZone = await POST(
      postRequest(validBody({ timeZone: "Not/AZone" })),
    );
    const badZoneBody = await readBody<ErrorBody>(badZone);
    expect(badZone.status).toBe(422);
    expect(badZoneBody.error.fieldErrors?.timeZone).toEqual([
      "Choose a valid time zone.",
    ]);
    expect(db.calls).toHaveLength(0);
  });

  it("rejects a nonexistent daylight-saving local time with a specific message", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest(
        validBody({
          localStart: "2030-10-06T02:30",
          timeZone: "Australia/Melbourne",
        }),
      ),
    );
    const body = await readBody<ErrorBody>(response);

    expect(response.status).toBe(422);
    expect(body.error.fieldErrors?.localStart?.[0]).toBe(
      NONEXISTENT_LOCAL_TIME_MESSAGE,
    );
    expect(db.calls).toHaveLength(0);
  });

  it("rejects a create timestamp in the past or exactly now", async () => {
    vi.setSystemTime(new Date(FUTURE_ISO));
    const db = createFakeConsultationsDb();
    authenticate(db);

    const exactNow = await POST(postRequest(validBody()));
    const past = await POST(
      postRequest(validBody({ localStart: "2030-06-15T09:29" })),
    );

    expect(exactNow.status).toBe(422);
    expect((await readBody<ErrorBody>(exactNow)).error).toEqual({
      code: "validation_error",
      message: "Choose a date and time in the future.",
      fieldErrors: {
        scheduledAt: ["Choose a date and time in the future."],
      },
    });
    expect(past.status).toBe(422);
    expect(db.calls).toHaveLength(0);
  });

  it("enforces minimum notice and accepts the exact notice boundary", async () => {
    vi.setSystemTime(new Date(FUTURE_ISO));
    const db = createFakeConsultationsDb();
    authenticate(db);

    const tooSoon = await POST(
      postRequest(validBody({ localStart: "2030-06-15T10:29" })),
    );
    expect(tooSoon.status).toBe(422);
    expect((await readBody<ErrorBody>(tooSoon)).error).toEqual({
      code: "validation_error",
      message: minNoticeMessage(60),
      fieldErrors: { scheduledAt: [minNoticeMessage(60)] },
    });
    expect(db.calls).toHaveLength(0);

    const atBoundary = await POST(
      postRequest(validBody({ localStart: "2030-06-15T10:30" })),
    );
    expect(atBoundary.status).toBe(201);
    expect(db.calls).toHaveLength(1);
  });

  it("creates the booking for the session user, normalises fields, and ignores no client owner", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest({
        firstName: "  Mia  ",
        lastName: "  Chen  ",
        reason: "  Maths Methods 1/2 — calculus.  ",
        localStart: "2030-06-15T09:30",
        timeZone: "Australia/Melbourne",
      }),
    );
    const body = await readBody<SuccessBody<Consultation>>(response);

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );
    expect(body.data).toMatchObject({
      student_id: STUDENT_ID,
      first_name: "Mia",
      last_name: "Chen",
      reason: "Maths Methods 1/2 — calculus.",
      scheduled_at: "2030-06-14T23:30:00.000Z",
      time_zone: "Australia/Melbourne",
      duration_minutes: 60,
      status: "scheduled",
    });

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]).toMatchObject({
      operation: "insert",
      cardinality: "single",
      selectColumns: "*",
      payload: {
        student_id: STUDENT_ID,
        first_name: "Mia",
        last_name: "Chen",
        reason: "Maths Methods 1/2 — calculus.",
        scheduled_at: "2030-06-14T23:30:00.000Z",
        time_zone: "Australia/Melbourne",
        duration_minutes: 60,
      },
    });
    expect(Object.keys(db.calls[0].payload ?? {}).sort()).toEqual([
      "duration_minutes",
      "first_name",
      "last_name",
      "reason",
      "scheduled_at",
      "student_id",
      "time_zone",
    ]);
  });

  it("accepts values at the maximum field lengths", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest(
        validBody({
          firstName: "a".repeat(80),
          lastName: "b".repeat(80),
          reason: "c".repeat(1000),
        }),
      ),
    );

    expect(response.status).toBe(201);
    expect(db.calls).toHaveLength(1);
  });

  it("maps a database check-constraint violation (23514) to 422 validation_error", async () => {
    const db = createFakeConsultationsDb();
    db.errors.insert = { message: "check constraint violated", code: "23514" };
    authenticate(db);

    const response = await POST(postRequest(validBody()));

    expect(response.status).toBe(422);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "validation_error",
        message: "Check the consultation details and try again.",
      },
    });
  });

  it("maps the database future-time trigger violation to a scheduledAt field error", async () => {
    const db = createFakeConsultationsDb();
    db.errors.insert = {
      code: "23514",
      message: "Choose a date and time in the future.",
    };
    authenticate(db);

    const response = await POST(postRequest(validBody()));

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
    const db = createFakeConsultationsDb();
    db.errors.insert = {
      code: "23P01",
      message: "You already have a consultation at that time.",
    };
    authenticate(db);

    const response = await POST(postRequest(validBody()));

    expect(response.status).toBe(409);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "conflict",
        message: OVERLAP_MESSAGE,
        fieldErrors: { scheduledAt: [OVERLAP_MESSAGE] },
      },
    });
  });

  it("replays an idempotent create without inserting a second booking", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    const headers = { "Idempotency-Key": "booking-attempt-123" };

    const first = await POST(postRequest(validBody(), undefined, headers));
    const second = await POST(postRequest(validBody(), undefined, headers));

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    const firstBody = await readBody<SuccessBody<Consultation>>(first);
    const secondBody = await readBody<SuccessBody<Consultation>>(second);
    expect(secondBody.data.id).toBe(firstBody.data.id);
    expect(db.rows).toHaveLength(1);
    expect(db.rpcCalls.map((call) => call.fn)).toEqual([
      "consume_rate_limit",
      "get_scheduling_settings",
      "get_idempotent_booking",
      "remember_booking_idempotency_key",
      "consume_rate_limit",
      "get_scheduling_settings",
      "get_idempotent_booking",
    ]);
  });

  it("accepts an Idempotency-Key at the 200-character limit", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest(validBody(), undefined, { "Idempotency-Key": "k".repeat(200) }),
    );

    expect(response.status).toBe(201);
    expect(db.rows).toHaveLength(1);
    expect(db.rpcCalls.map((call) => call.fn)).toContain(
      "remember_booking_idempotency_key",
    );
  });

  it("rejects an overlong Idempotency-Key with 400 before reading the body", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest(validBody(), undefined, { "Idempotency-Key": "x".repeat(201) }),
    );

    expect(response.status).toBe(400);
    expect(db.calls).toHaveLength(0);
  });

  it("treats a whitespace-only Idempotency-Key as absent", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const response = await POST(
      postRequest(validBody(), undefined, { "Idempotency-Key": "   " }),
    );

    expect(response.status).toBe(201);
    expect(db.rows).toHaveLength(1);
    expect(db.rpcCalls.map((call) => call.fn)).toEqual([
      "consume_rate_limit",
      "get_scheduling_settings",
    ]);
  });

  it("returns 500 and does not insert when the idempotency lookup RPC fails", async () => {
    const db = createFakeConsultationsDb();
    db.setRpcOutcome("get_idempotent_booking", {
      error: { message: "rpc unavailable" },
    });
    authenticate(db);

    const response = await POST(
      postRequest(validBody(), undefined, { "Idempotency-Key": "booking-key-1" }),
    );

    expect(response.status).toBe(500);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "internal_error",
        message: "Could not create the consultation. Try again.",
      },
    });
    expect(db.rows).toHaveLength(0);
    expect(db.calls).toHaveLength(0);
    expect(console.error).toHaveBeenCalledWith(
      "POST /api/consultations idempotency lookup failed:",
      "rpc unavailable",
    );
  });

  it("still returns 201 and logs when storing the idempotency key fails", async () => {
    const db = createFakeConsultationsDb();
    db.setRpcOutcome("remember_booking_idempotency_key", {
      error: { message: "store failed" },
    });
    authenticate(db);

    const response = await POST(
      postRequest(validBody(), undefined, { "Idempotency-Key": "booking-key-2" }),
    );

    expect(response.status).toBe(201);
    expect(db.rows).toHaveLength(1);
    expect(console.error).toHaveBeenCalledWith(
      "POST /api/consultations idempotency store failed:",
      "store failed",
    );
  });

  it("returns a generic 500 when the insert fails unexpectedly", async () => {
    const db = createFakeConsultationsDb();
    db.errors.insert = { message: "connection reset" };
    authenticate(db);

    const response = await POST(postRequest(validBody()));

    expect(response.status).toBe(500);
    expect(await readBody<ErrorBody>(response)).toEqual({
      error: {
        code: "internal_error",
        message: "Could not create the consultation. Try again.",
      },
    });
    expect(console.error).toHaveBeenCalledWith(
      "POST /api/consultations failed:",
      undefined,
      "connection reset",
    );
  });

  it("books for the signed-in admin's own user id when an admin uses the student flow", async () => {
    const db = createFakeConsultationsDb();
    const adminUser = makeUser(
      "admin@contour.example",
      "33333333-3333-4333-8333-333333333333",
    );
    mockedRequireApiContext.mockResolvedValue(
      makeAuthResult({ supabase: db.client, role: "admin", user: adminUser }),
    );

    const response = await POST(postRequest(validBody()));

    expect(response.status).toBe(201);
    expect(db.calls[0].payload?.student_id).toBe(adminUser.id);
  });
});
