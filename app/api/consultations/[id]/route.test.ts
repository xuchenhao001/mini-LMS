import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PATCH } from "@/app/api/consultations/[id]/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import type { Consultation } from "@/lib/consultations/types";
import { NONEXISTENT_LOCAL_TIME_MESSAGE } from "@/lib/scheduling/policy";
import { createFakeConsultationsDb } from "@/tests/helpers/fake-consultations-db";
import {
  CONSULTATION_ID,
  FUTURE_ISO,
  FUTURE_LOCAL_START,
  FUTURE_TIME_ZONE,
  makeAuthResult,
  makeConsultation,
} from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);
const NOW_ISO = "2030-06-15T00:00:00.000Z";

function authenticate(db: ReturnType<typeof createFakeConsultationsDb>) {
  mockedRequireApiContext.mockResolvedValue(
    makeAuthResult({ supabase: db.client }),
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
  error: { code: string; message: string; fieldErrors?: Record<string, string[]> };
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

describe("PATCH /api/consultations/:id — guards and validation", () => {
  it("returns the auth guard response and does not query when unauthenticated", async () => {
    mockedRequireApiContext.mockResolvedValue({
      context: null,
      response: jsonError("unauthenticated", "Sign in to continue.", 401),
    });
    const db = createFakeConsultationsDb();

    const response = await invokePatch({ status: "cancelled" });

    expect(response.status).toBe(401);
    expect(db.rpcCalls).toHaveLength(0);
  });

  it("rejects cross-origin requests with 403", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    const response = await invokePatch(
      { status: "cancelled" },
      { headers: { Origin: "https://evil.example" } },
    );
    expect(response.status).toBe(403);
  });

  it("returns 429 when the rate limit is exhausted", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    db.setRpcOutcome("consume_rate_limit", { data: false, error: null });
    const response = await invokePatch({ status: "cancelled" });
    expect(response.status).toBe(429);
    expect(db.rpcCalls.some((call) => call.fn === "cancel_consultation")).toBe(false);
  });

  it("rejects malformed ids, malformed bodies, wrong content types and invalid schemas", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);

    const badId = await invokePatch({ status: "cancelled" }, { id: "not-a-uuid" });
    expect(badId.status).toBe(404);

    const malformed = await invokePatch(undefined, { raw: '{"status":' });
    expect(malformed.status).toBe(400);

    const wrongType = await invokePatch(
      { status: "cancelled" },
      { headers: { "Content-Type": "text/plain" } },
    );
    expect(wrongType.status).toBe(415);

    const both = await invokePatch({
      localStart: FUTURE_LOCAL_START,
      timeZone: FUTURE_TIME_ZONE,
      status: "cancelled",
    });
    expect(both.status).toBe(422);

    const empty = await invokePatch({});
    expect(empty.status).toBe(422);
    expect(db.rpcCalls.filter((call) => call.fn !== "consume_rate_limit")).toHaveLength(0);
  });

  it("rejects a nonexistent daylight-saving local time before calling the RPC", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    const response = await invokePatch({
      localStart: "2030-10-06T02:30",
      timeZone: FUTURE_TIME_ZONE,
    });
    expect(response.status).toBe(422);
    expect(await readBody<ErrorBody>(response)).toMatchObject({
      error: { code: "validation_error", message: NONEXISTENT_LOCAL_TIME_MESSAGE },
    });
    expect(db.rpcCalls.some((call) => call.fn === "reschedule_consultation")).toBe(false);
  });

  it("rejects staff outcome statuses on the student endpoint before calling an RPC", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    for (const status of ["scheduled", "completed", "no_show"] as const) {
      const response = await invokePatch({ status });
      expect(response.status).toBe(422);
      expect((await readBody<ErrorBody>(response)).error.fieldErrors).toHaveProperty(
        "status",
      );
    }
    expect(
      db.rpcCalls.filter((call) => call.fn !== "consume_rate_limit"),
    ).toHaveLength(0);
  });
});

describe("PATCH /api/consultations/:id — RPC delegation and error mapping", () => {
  it("delegates rescheduling to reschedule_consultation with the resolved instant", async () => {
    const updated = makeConsultation({ scheduled_at: FUTURE_ISO });
    const db = createFakeConsultationsDb();
    authenticate(db);
    db.setRpcOutcome("reschedule_consultation", { data: updated, error: null });

    const response = await invokePatch({
      localStart: FUTURE_LOCAL_START,
      timeZone: FUTURE_TIME_ZONE,
    });

    expect(response.status).toBe(200);
    expect((await readBody<SuccessBody<Consultation>>(response)).data.id).toBe(updated.id);
    expect(db.rpcCalls).toContainEqual({
      fn: "reschedule_consultation",
      args: {
        p_consultation_id: CONSULTATION_ID,
        p_scheduled_at: FUTURE_ISO,
        p_time_zone: FUTURE_TIME_ZONE,
      },
    });
  });

  it("maps RPC errors for reschedule to the expected API status and field errors", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    const cases: Array<{
      error: { code?: string; message: string };
      status: number;
      code: string;
      message: string;
    }> = [
      {
        error: { code: "23514", message: "Choose a date and time in the future." },
        status: 422,
        code: "validation_error",
        message: "Choose a date and time in the future.",
      },
      {
        error: { code: "23P01", message: "That tutor is already booked at that time." },
        status: 409,
        code: "conflict",
        message: "That tutor is already booked at that time.",
      },
      {
        error: { code: "P0001", message: "This consultation can no longer be changed." },
        status: 409,
        code: "conflict",
        message: "This consultation can no longer be changed.",
      },
      {
        error: { code: "P0002", message: "Consultation not found." },
        status: 404,
        code: "not_found",
        message: "Consultation not found.",
      },
      {
        error: { code: "42501", message: "You do not have permission to change this consultation." },
        status: 403,
        code: "forbidden",
        message: "You do not have permission to change this consultation.",
      },
      {
        error: { code: "XX000", message: "boom" },
        status: 500,
        code: "internal_error",
        message: "Could not reschedule the consultation. Try again.",
      },
    ];

    for (const testCase of cases) {
      db.setRpcOutcome("reschedule_consultation", { data: null, error: testCase.error });
      const response = await invokePatch({
        localStart: FUTURE_LOCAL_START,
        timeZone: FUTURE_TIME_ZONE,
      });
      expect(response.status, testCase.error.message).toBe(testCase.status);
      const body = await readBody<ErrorBody>(response);
      expect(body.error.code).toBe(testCase.code);
      expect(body.error.message).toBe(testCase.message);
      if (testCase.status === 409 || testCase.status === 422) {
        expect(body.error.fieldErrors?.scheduledAt?.[0]).toBe(testCase.message);
      }
    }
  });

  it("delegates cancellation to cancel_consultation and returns the updated row", async () => {
    const cancelled = makeConsultation({ status: "cancelled" });
    const db = createFakeConsultationsDb();
    authenticate(db);
    db.setRpcOutcome("cancel_consultation", { data: cancelled, error: null });

    const response = await invokePatch({ status: "cancelled" });

    expect(response.status).toBe(200);
    expect((await readBody<SuccessBody<Consultation>>(response)).data.status).toBe(
      "cancelled",
    );
    expect(db.rpcCalls).toContainEqual({
      fn: "cancel_consultation",
      args: { p_consultation_id: CONSULTATION_ID },
    });
  });

  it("maps cancel_consultation errors through the shared RPC error envelope", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    db.setRpcOutcome("cancel_consultation", {
      data: null,
      error: { code: "P0001", message: "This consultation can no longer be changed." },
    });
    const conflict = await invokePatch({ status: "cancelled" });
    expect(conflict.status).toBe(409);

    db.setRpcOutcome("cancel_consultation", {
      data: null,
      error: { code: "XX000", message: "boom" },
    });
    const failure = await invokePatch({ status: "cancelled" });
    expect(failure.status).toBe(500);
  });
});
