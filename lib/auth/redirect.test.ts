import { describe, expect, it } from "vitest";

import { safeNextPath } from "@/lib/auth/redirect";

describe("safeNextPath", () => {
  it("keeps ordinary relative paths", () => {
    expect(safeNextPath("/dashboard")).toBe("/dashboard");
    expect(safeNextPath("/consultations/new")).toBe("/consultations/new");
    expect(safeNextPath("/admin?tab=all")).toBe("/admin?tab=all");
  });

  it.each([
    "https://evil.example",
    "//evil.example/path",
    "/\\evil.example",
    "javascript:alert(1)",
    "dashboard",
    "",
    null,
    undefined,
  ])("falls back for unsafe value %s", (value) => {
    expect(safeNextPath(value)).toBe("/dashboard");
  });

  it("uses a caller-supplied fallback", () => {
    expect(safeNextPath("//evil.example", "/")).toBe("/");
  });
});
