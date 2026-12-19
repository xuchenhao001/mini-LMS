import { describe, expect, it, vi } from "vitest";

import { jsonRpcError } from "@/lib/api/rpc-error";

async function bodyOf(response: Response) {
  return (await response.json()) as {
    error: { code: string; message: string; fieldErrors?: Record<string, string[]> };
  };
}

describe("jsonRpcError", () => {
  it.each([
    ["42501", 403, "forbidden"],
    ["P0002", 404, "not_found"],
    ["P0001", 409, "conflict"],
    ["23505", 409, "conflict"],
    ["23P01", 409, "conflict"],
    ["23514", 422, "validation_error"],
    ["22023", 422, "validation_error"],
    ["23503", 422, "validation_error"],
  ] as const)("maps %s to %i %s", async (code, status, expectedCode) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = jsonRpcError({ code, message: "Database message." }, "Fallback.", "scheduledAt");
    expect(response.status).toBe(status);
    const body = await bodyOf(response);
    expect(body.error.code).toBe(expectedCode);
    if (code === "23503") {
      expect(body.error.message).toBe("Choose a valid reference and try again.");
    } else {
      expect(body.error.message).toBe("Database message.");
    }
    if (status === 409 || status === 422) {
      expect(body.error.fieldErrors).toEqual({ scheduledAt: ["Database message."] });
    }
  });

  it("uses a safe default when the database message is blank", async () => {
    const response = jsonRpcError({ code: "P0002", message: "" }, "Not found fallback.");
    expect(response.status).toBe(404);
    expect((await bodyOf(response)).error.message).toBe("Not found.");

    const unknown = jsonRpcError({ code: "XX000", message: "" }, "Fallback message.");
    expect(unknown.status).toBe(500);
    expect((await bodyOf(unknown)).error.message).toBe("Fallback message.");
  });

  it("maps unknown errors by message heuristics and otherwise returns 500", async () => {
    const overlap = jsonRpcError({ code: "XX000", message: "That tutor is not available." }, "Fallback.");
    expect(overlap.status).toBe(409);

    const permission = jsonRpcError({ code: "XX000", message: "permission denied for table" }, "Fallback.");
    expect(permission.status).toBe(403);

    const unknown = jsonRpcError({ code: "XX000", message: "boom" }, "Could not save. Try again.");
    expect(unknown.status).toBe(500);
    expect((await bodyOf(unknown)).error).toEqual({
      code: "internal_error",
      message: "Could not save. Try again.",
    });
  });
});
