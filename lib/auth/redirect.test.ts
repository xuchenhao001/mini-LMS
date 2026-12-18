import { describe, expect, it } from "vitest";

import { safeNextPath } from "@/lib/auth/redirect";

describe("safeNextPath", () => {
  it("keeps ordinary relative paths", () => {
    expect(safeNextPath("/dashboard")).toBe("/dashboard");
    expect(safeNextPath("/consultations/new")).toBe("/consultations/new");
    expect(safeNextPath("/admin?tab=all")).toBe("/admin?tab=all");
    expect(safeNextPath("/admin?tab=all#latest")).toBe(
      "/admin?tab=all#latest",
    );
  });

  it.each([
    "https://evil.example",
    "//evil.example/path",
    "/\\evil.example",
    "/\\evil.example/path",
    "javascript:alert(1)",
    "dashboard",
    "",
    null,
    undefined,
    // URL parsing strips tabs/newlines, turning these into "//evil.example".
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    "/\t\\evil.example",
    "/\u0000/evil.example",
    "/\u007f/evil.example",
    // Dot-segment normalisation turns these single-slash paths into the
    // protocol-relative pathname "//evil.example".
    "/.//evil.example",
    "/a/..//evil.example",
    "/dashboard/..//evil.example",
    "/%2e%2e//evil.example",
    "/a/%2e%2e//evil.example",
    "/././/evil.example",
    "/././/evil.example/path",
  ])("falls back for unsafe value %j", (value) => {
    expect(safeNextPath(value)).toBe("/dashboard");
  });

  it("normalises dot segments within the same origin and keeps single-slash paths", () => {
    expect(safeNextPath("/a/../dashboard")).toBe("/dashboard");
    expect(safeNextPath("/dashboard/./today?tab=upcoming#top")).toBe(
      "/dashboard/today?tab=upcoming#top",
    );
    expect(safeNextPath("/.evil.example")).toBe("/.evil.example");
    expect(safeNextPath("/%2F%2Fevil.example")).toBe("/%2F%2Fevil.example");
  });

  it("uses a caller-supplied fallback", () => {
    expect(safeNextPath("//evil.example", "/")).toBe("/");
    expect(safeNextPath("/\t/evil.example", "/login")).toBe("/login");
    expect(safeNextPath("/.//evil.example", "/login")).toBe("/login");
  });
});
