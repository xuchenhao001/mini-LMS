import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createConsultationRequest,
  scheduleFieldError,
  updateConsultationRequest,
} from "@/lib/consultations/client";
import {
  makeConsultation,
  STUDENT_ID,
} from "@/tests/helpers/fixtures";

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createConsultationRequest", () => {
  it("POSTs the validated payload as JSON with same-origin credentials", async () => {
    const consultation = makeConsultation();
    fetchMock.mockResolvedValue(jsonResponse({ data: consultation }, 201));
    const input = {
      firstName: "Mia",
      lastName: "Chen",
      reason: "Maths Methods 1/2",
      tutorId: "55555555-5555-4555-8555-555555555555",
      localStart: "2030-06-15T09:30",
      timeZone: "Australia/Melbourne",
    };

    const result = await createConsultationRequest(input);

    expect(result).toEqual({ ok: true, data: consultation });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/consultations", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  });

  it("returns a generic error when a successful response has an unexpected body", async () => {
    for (const body of [{}, [], "ok", 42, null, true]) {
      fetchMock.mockResolvedValueOnce(jsonResponse(body));
      const result = await createConsultationRequest({
        firstName: "Mia",
        lastName: "Chen",
        reason: "Reason",
        tutorId: "55555555-5555-4555-8555-555555555555",
        localStart: "2030-06-15T09:30",
      timeZone: "Australia/Melbourne",
      });
      expect(result).toEqual({
        ok: false,
        message: "The server returned an unexpected response.",
      });
    }
  });

  it("surfaces the API error envelope including code and fieldErrors", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: "validation_error",
            message: "Choose a date and time in the future.",
            fieldErrors: {
              scheduledAt: ["Choose a date and time in the future."],
            },
          },
        },
        422,
      ),
    );

    const result = await createConsultationRequest({
      firstName: "Mia",
      lastName: "Chen",
      reason: "Reason",
      tutorId: "55555555-5555-4555-8555-555555555555",
      localStart: "2030-06-15T09:30",
      timeZone: "Australia/Melbourne",
    });

    expect(result).toEqual({
      ok: false,
      code: "validation_error",
      message: "Choose a date and time in the future.",
      fieldErrors: { scheduledAt: ["Choose a date and time in the future."] },
    });
  });

  it("falls back to a generic message when an error response is not JSON or lacks an envelope", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("Internal Server Error", { status: 500 }),
    );
    const nonJson = await createConsultationRequest({
      firstName: "Mia",
      lastName: "Chen",
      reason: "Reason",
      tutorId: "55555555-5555-4555-8555-555555555555",
      localStart: "2030-06-15T09:30",
      timeZone: "Australia/Melbourne",
    });
    expect(nonJson).toEqual({
      ok: false,
      message: "Something went wrong. Check your connection and try again.",
    });

    for (const body of [null, "plain string", 500, { error: "oops" }, { error: { code: 422 } }]) {
      fetchMock.mockResolvedValueOnce(jsonResponse(body, 400));
      const result = await createConsultationRequest({
        firstName: "Mia",
        lastName: "Chen",
        reason: "Reason",
        tutorId: "55555555-5555-4555-8555-555555555555",
        localStart: "2030-06-15T09:30",
      timeZone: "Australia/Melbourne",
      });
      expect(result).toEqual({
        ok: false,
        message: "Something went wrong. Check your connection and try again.",
      });
    }
  });

  it("handles a network failure without throwing", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const result = await createConsultationRequest({
      firstName: "Mia",
      lastName: "Chen",
      reason: "Reason",
      tutorId: "55555555-5555-4555-8555-555555555555",
      localStart: "2030-06-15T09:30",
      timeZone: "Australia/Melbourne",
    });

    expect(result).toEqual({
      ok: false,
      message: "Could not reach the server. Check your connection and try again.",
    });
  });

  it("handles a 204/empty success body as an unexpected response", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    const result = await createConsultationRequest({
      firstName: "Mia",
      lastName: "Chen",
      reason: "Reason",
      tutorId: "55555555-5555-4555-8555-555555555555",
      localStart: "2030-06-15T09:30",
      timeZone: "Australia/Melbourne",
    });

    expect(result).toEqual({
      ok: false,
      message: "The server returned an unexpected response.",
    });
  });
});

describe("updateConsultationRequest", () => {
  it.each([
    { label: "cancelled", input: { status: "cancelled" as const } },
    {
      label: "rescheduled",
      input: {
        localStart: "2030-06-20T09:30",
        timeZone: "Australia/Melbourne",
      },
    },
  ])("PATCHes the encoded consultation URL for $label", async ({ input }) => {
    const updated = makeConsultation({ student_id: STUDENT_ID });
    fetchMock.mockResolvedValue(jsonResponse({ data: updated }));

    const result = await updateConsultationRequest("id/with spaces", input);

    expect(result).toEqual({ ok: true, data: updated });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/consultations/id%2Fwith%20spaces",
      {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
  });

  it("sends an Idempotency-Key header when supplied", async () => {
    const created = makeConsultation();
    fetchMock.mockResolvedValue(jsonResponse({ data: created }, 201));

    await createConsultationRequest(
      {
        firstName: "Mia",
        lastName: "Chen",
        reason: "Reason",
        tutorId: "55555555-5555-4555-8555-555555555555",
        localStart: "2030-06-15T09:30",
        timeZone: "Australia/Melbourne",
      },
      { idempotencyKey: "attempt-1" },
    );

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.headers).toEqual({
      "Content-Type": "application/json",
      "Idempotency-Key": "attempt-1",
    });
  });
});

describe("scheduleFieldError", () => {
  it("prefers scheduledAt, then localStart, then timeZone", () => {
    expect(
      scheduleFieldError({
        ok: false,
        message: "nope",
        fieldErrors: {
          scheduledAt: ["Policy error."],
          localStart: ["Local error."],
          timeZone: ["Zone error."],
        },
      }),
    ).toBe("Policy error.");
    expect(
      scheduleFieldError({
        ok: false,
        message: "nope",
        fieldErrors: {
          localStart: ["Local error."],
          timeZone: ["Zone error."],
        },
      }),
    ).toBe("Local error.");
    expect(
      scheduleFieldError({
        ok: false,
        message: "nope",
        fieldErrors: { timeZone: ["Zone error."] },
      }),
    ).toBe("Zone error.");
    expect(
      scheduleFieldError({
        ok: false,
        message: "nope",
        fieldErrors: { firstName: ["Name error."] },
      }),
    ).toBeUndefined();
    expect(
      scheduleFieldError({ ok: false, message: "nope" }),
    ).toBeUndefined();
  });
});
