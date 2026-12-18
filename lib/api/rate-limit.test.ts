import { afterEach, describe, expect, it, vi } from "vitest";

import { enforceRateLimit } from "@/lib/api/rate-limit";
import { createFakeConsultationsDb } from "@/tests/helpers/fake-consultations-db";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("enforceRateLimit", () => {
  it("allows the request when the RPC returns true", async () => {
    const db = createFakeConsultationsDb();

    await expect(
      enforceRateLimit(db.client as never, "consultation_create"),
    ).resolves.toBeNull();
    expect(db.rpcCalls).toEqual([
      { fn: "consume_rate_limit", args: { p_action: "consultation_create" } },
    ]);
  });

  it("returns 429 with Retry-After when the quota is exhausted", async () => {
    const db = createFakeConsultationsDb();
    db.setRpcOutcome("consume_rate_limit", { data: false });

    const response = await enforceRateLimit(
      db.client as never,
      "consultation_update",
    );
    const body = await response?.json();

    expect(response?.status).toBe(429);
    expect(response?.headers.get("retry-after")).toBe("300");
    expect(response?.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );
    expect(body).toEqual({
      error: {
        code: "rate_limited",
        message: "Too many requests. Wait a few minutes and try again.",
      },
    });
  });

  it("fails open and logs when the rate-limit RPC errors", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = createFakeConsultationsDb();
    db.setRpcOutcome("consume_rate_limit", {
      error: { message: "function does not exist" },
    });

    await expect(
      enforceRateLimit(db.client as never, "consultation_create"),
    ).resolves.toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      "Rate limit check failed (consultation_create):",
      "function does not exist",
    );
  });
});
