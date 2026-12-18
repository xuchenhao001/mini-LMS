import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/consultations/[id]/ics/route";
import { jsonError } from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { createFakeConsultationsDb } from "@/tests/helpers/fake-consultations-db";
import {
  CONSULTATION_ID,
  makeAuthResult,
  makeConsultation,
} from "@/tests/helpers/fixtures";

vi.mock("@/lib/api/session", () => ({
  requireApiContext: vi.fn(),
}));

const mockedRequireApiContext = vi.mocked(requireApiContext);

function authenticate(
  db: ReturnType<typeof createFakeConsultationsDb>,
  role: "student" | "admin" = "student",
) {
  mockedRequireApiContext.mockResolvedValue(
    makeAuthResult({ supabase: db.client, role }),
  );
}

function invokeGet(id = CONSULTATION_ID) {
  return GET(new Request(`http://localhost:3000/api/consultations/${id}/ics`), {
    params: Promise.resolve({ id }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/consultations/:id/ics", () => {
  it("returns the auth guard response when unauthenticated", async () => {
    mockedRequireApiContext.mockResolvedValue({
      context: null,
      response: jsonError("unauthenticated", "Sign in to continue.", 401),
    });
    const db = createFakeConsultationsDb();
    const response = await invokeGet();
    expect(response.status).toBe(401);
    expect(db.calls).toHaveLength(0);
  });

  it("returns 404 for a malformed id before querying", async () => {
    const db = createFakeConsultationsDb();
    authenticate(db);
    const response = await invokeGet("not-a-uuid");
    expect(response.status).toBe(404);
    expect(db.calls).toHaveLength(0);
  });

  it("returns 404 when the row is hidden or missing", async () => {
    const db = createFakeConsultationsDb([]);
    authenticate(db);
    const response = await invokeGet();
    expect(response.status).toBe(404);
  });

  it("returns a downloadable iCalendar file with no-store headers", async () => {
    const row = makeConsultation({
      scheduled_at: "2030-06-14T23:30:00.000Z",
      duration_minutes: 60,
    });
    const db = createFakeConsultationsDb([row]);
    authenticate(db);

    const response = await invokeGet();
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/calendar; charset=utf-8",
    );
    expect(response.headers.get("content-disposition")).toBe(
      'attachment; filename="contour-consultation-aaaaaaaa.ics"',
    );
    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );
    expect(body).toContain("DTSTART:20300614T233000Z");
    expect(body).toContain("DTEND:20300615T003000Z");
    expect(body).toContain("SUMMARY:Consultation for Mia Chen");
  });

  it("returns 500 when the lookup fails", async () => {
    const db = createFakeConsultationsDb([makeConsultation()]);
    db.errors.select = { message: "lookup failed" };
    authenticate(db);
    const response = await invokeGet();
    expect(response.status).toBe(500);
    expect(console.error).toHaveBeenCalledWith(
      "GET consultation calendar export failed:",
      "lookup failed",
    );
  });
});
