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
  NONEXISTENT_LOCAL_TIME_MESSAGE,
  OVERLAP_MESSAGE,
  PAST_SCHEDULE_MESSAGE,
} from "@/lib/scheduling/policy";
import { createFakeConsultationsDb } from "@/tests/helpers/fake-consultations-db";
import {
  ADMIN_ID,
  CONSULTATION_ID,
  FUTURE_ISO,
  FUTURE_LOCAL_START,
  FUTURE_TIME_ZONE,
  makeAuthResult,
  makeConsultation,
  makeUser,
  STUDENT_ID,
  TUTOR_ID,
} from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);
const URL = "http://localhost:3000/api/consultations";

function authenticate(
  db: ReturnType<typeof createFakeConsultationsDb>,
  options: { email?: string | null; role?: "student" | "admin"; user?: ReturnType<typeof makeUser> } = {},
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
    tutorId: TUTOR_ID,
    localStart: FUTURE_LOCAL_START,
    timeZone: FUTURE_TIME_ZONE,
    ...overrides,
  };
}

type ErrorBody = {
  error: { code: string; message: string; fieldErrors?: Record<string, string[]> };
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
  it("returns the auth guard response when unauthenticated", async () => {
    mockUnauthenticated();
    const db = createFakeConsultationsDb();

    const response = await GET(getRequest());

    expect(response.status).toBe(401);
    expect(db.calls).toHaveLength(0);
  });

  it("returns the first RLS-visible page ordered by scheduled time with pagination meta", async () => {
    const earlier = makeConsultation({ id: CONSULTATION_ID, scheduled_at: "2030-06-10T10:00:00.000Z" });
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
    expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(response.headers.get("vary")).toBe("Cookie");
    expect(body.data.map((row) => row.id)).toEqual([CONSULTATION_ID, later.id]);
    expect(body.pagination).toEqual({
      limit: DEFAULT_CONSULTATIONS_PAGE_SIZE,
      offset: 0,
      total: 2,
      hasMore: false,
    });
    expect(db.calls[0]).toMatchObject({
      operation: "select",
      selectColumns: "*",
      countRequested: "exact",
      cardinality: "many",
    });
  });

  it("validates query parameters and handles out-of-range pages", async () => {
    const db = createFakeConsultationsDb([]);
    authenticate(db);
    const invalid = await GET(getRequest("?limit=101&offset=-1"));
    expect(invalid.status).toBe(422);
    expect(await readBody<ErrorBody>(invalid)).toMatchObject({
      error: { code: "validation_error" },
    });

    const db2 = createFakeConsultationsDb([makeConsultation()]);
    authenticate(db2);
    const response = await GET(
      getRequest(`?limit=${MAX_CONSULTATIONS_PAGE_SIZE}&offset=50`),
    );
    expect(response.status).toBe(200);
    const body = await readBody<PaginatedBody<Consultation[]>>(response);
    expect(body.data).toEqual([]);
    expect(body.pagination).toMatchObject({ total: 1, hasMore: false });
  });
});

describe("POST /api/consultations", () => {
  it("returns the auth guard response when unauthenticated", async () => {
    mockUnauthenticated();
    const db = createFakeConsultationsDb();
    const response = await POST(postRequest(validBody()));
    expect(response.status).toBe(401);
    expect(db.calls).toHaveLength(0);
  });

  it("rejects cross-origin requests with 403", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    const response = await POST(
      postRequest(validBody(), undefined, { Origin: "https://evil.example" }),
    );
    expect(response.status).toBe(403);
  });

  it("rejects malformed JSON and validation errors before querying", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const malformed = await POST(postRequest(undefined, '{"firstName":'));
    expect(malformed.status).toBe(400);

    const missingTutor = await POST(
      postRequest({ ...validBody(), tutorId: "not-a-uuid" }),
    );
    expect(missingTutor.status).toBe(422);
    expect(
      (await readBody<ErrorBody>(missingTutor)).error.fieldErrors,
    ).toHaveProperty("tutorId");
    expect(db.calls).toHaveLength(0);
  });

  it("rejects a nonexistent daylight-saving local time with a specific message", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    const response = await POST(
      postRequest(validBody({ localStart: "2030-10-06T02:30" })),
    );
    expect(response.status).toBe(422);
    expect((await readBody<ErrorBody>(response)).error).toMatchObject({
      code: "validation_error",
      message: NONEXISTENT_LOCAL_TIME_MESSAGE,
    });
  });

  it("rejects a create time in the past", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    const response = await POST(
      postRequest(validBody({ localStart: "2029-12-31T09:30" })),
    );
    expect(response.status).toBe(422);
    expect((await readBody<ErrorBody>(response)).error.message).toBe(
      PAST_SCHEDULE_MESSAGE,
    );
  });

  it("creates the booking for the session user with the selected tutor and ignores a client owner", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    const response = await POST(
      postRequest(
        validBody({
          firstName: "  Mia  ",
          lastName: " Chen ",
          reason: "  Calculus.  ",
          student_id: "22222222-2222-4222-8222-222222222222",
        }) as Record<string, unknown>,
      ),
    );
    // Unknown student_id is rejected by the strict schema.
    expect(response.status).toBe(422);
    const clean = await POST(postRequest(validBody({ firstName: "  Mia  ", reason: "  Calculus.  " })));
    expect(clean.status).toBe(201);
    const body = await readBody<SuccessBody<Consultation>>(clean);
    expect(body.data.student_id).toBe(STUDENT_ID);
    expect(body.data.assigned_tutor_id).toBe(TUTOR_ID);
    const insert = db.calls.find((call) => call.operation === "insert");
    expect(insert?.payload).toMatchObject({
      student_id: STUDENT_ID,
      first_name: "Mia",
      reason: "Calculus.",
      assigned_tutor_id: TUTOR_ID,
      scheduled_at: FUTURE_ISO,
      time_zone: FUTURE_TIME_ZONE,
      duration_minutes: 60,
    });
  });

  it("replays an idempotent create without inserting a second booking", async () => {
    const existing = makeConsultation();
    const db = createFakeConsultationsDb([existing]);
    authenticate(db);
    db.setRpcOutcome("get_idempotent_booking", { data: [existing], error: null });

    const response = await POST(
      postRequest(validBody(), undefined, { "Idempotency-Key": "attempt-1" }),
    );

    expect(response.status).toBe(200);
    expect((await readBody<SuccessBody<Consultation>>(response)).data.id).toBe(existing.id);
    expect(db.calls.some((call) => call.operation === "insert")).toBe(false);
  });

  it("maps database policy and overlap errors to field-level API errors", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    db.errors.insert = {
      code: "23514",
      message: "Choose a date and time in the future.",
    };
    const policy = await POST(postRequest(validBody()));
    expect(policy.status).toBe(422);
    expect((await readBody<ErrorBody>(policy)).error.fieldErrors?.scheduledAt?.[0]).toBe(
      PAST_SCHEDULE_MESSAGE,
    );

    db.errors.insert = {
      code: "23P01",
      message: 'conflicting key value violates exclusion constraint "consultations_no_student_overlap"',
    };
    const overlap = await POST(postRequest(validBody()));
    expect(overlap.status).toBe(409);
    expect((await readBody<ErrorBody>(overlap)).error.message).toBe(OVERLAP_MESSAGE);

    db.errors.insert = {
      code: "23514",
      message: "Choose an active tutor.",
    };
    const tutor = await POST(postRequest(validBody()));
    expect(tutor.status).toBe(422);
    expect((await readBody<ErrorBody>(tutor)).error.fieldErrors?.scheduledAt?.[0]).toBe(
      "Choose an active tutor.",
    );

    db.errors.insert = {
      code: "42501",
      message: "new row violates row-level security policy",
    };
    const forbidden = await POST(postRequest(validBody()));
    expect(forbidden.status).toBe(403);
  });

  it("maps a generic check-constraint violation and unexpected errors", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    db.errors.insert = { code: "23514", message: "some unnamed constraint" };
    const check = await POST(postRequest(validBody()));
    expect(check.status).toBe(422);
    expect((await readBody<ErrorBody>(check)).error.message).toBe(
      "Check the consultation details and try again.",
    );

    db.errors.insert = { code: "XX000", message: "boom" };
    const unexpected = await POST(postRequest(validBody()));
    expect(unexpected.status).toBe(500);
    expect((await readBody<ErrorBody>(unexpected)).error.message).toBe(
      "Could not create the consultation. Try again.",
    );
  });

  it("enforces the rate limit and still books when the limiter check fails open", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    db.setRpcOutcome("consume_rate_limit", {
      data: false,
      error: null,
    });
    const limited = await POST(postRequest(validBody()));
    expect(limited.status).toBe(429);
    expect(db.calls).toHaveLength(0);

    db.setRpcOutcome("consume_rate_limit", {
      data: null,
      error: { message: "rpc down" },
    });
    const response = await POST(postRequest(validBody()));
    expect(response.status).toBe(201);
  });

  it("books for the signed-in admin's own user id in the student flow", async () => {
    const adminUser = makeUser("admin@contour.example", ADMIN_ID);
    const db = createFakeConsultationsDb();
    authenticate(db, { role: "admin", user: adminUser });
    const response = await POST(postRequest(validBody()));
    expect(response.status).toBe(201);
    const insert = db.calls.find((call) => call.operation === "insert");
    expect(insert?.payload?.student_id).toBe(ADMIN_ID);
  });
});
