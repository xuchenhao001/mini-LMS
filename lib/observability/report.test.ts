import { describe, expect, it, vi } from "vitest";

import { reportError } from "@/lib/observability/report";

describe("reportError", () => {
  it("logs a structured event with error message, name and scalar context", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new TypeError("boom");

    reportError("workspace_error_boundary", error, {
      route: "/dashboard",
      attempt: 1,
      ignored: undefined,
    });

    expect(spy).toHaveBeenCalledWith("[observability] workspace_error_boundary", {
      event: "workspace_error_boundary",
      message: "boom",
      name: "TypeError",
      route: "/dashboard",
      attempt: 1,
    });
    spy.mockRestore();
  });

  it("handles string and unknown error values", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    reportError("event", "plain message");
    expect(spy).toHaveBeenLastCalledWith("[observability] event", {
      event: "event",
      message: "plain message",
    });
    reportError("event", 42);
    expect(spy).toHaveBeenLastCalledWith("[observability] event", {
      event: "event",
      message: "Unknown error",
    });
    spy.mockRestore();
  });
});
