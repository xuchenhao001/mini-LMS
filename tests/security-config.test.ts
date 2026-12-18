import { afterEach, describe, expect, it, vi } from "vitest";

import { getSsrCookieOptions } from "@/lib/supabase/cookies";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("security configuration", () => {
  it("sets hardened session cookie options and only marks them Secure in production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(getSsrCookieOptions()).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: false,
    });

    vi.stubEnv("NODE_ENV", "production");
    expect(getSsrCookieOptions()).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: true,
    });
  });

  it("emits the production security headers without unsafe-eval or wildcard sources", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    const configModule = await import("../next.config");
    const config = configModule.default;

    expect(config.poweredByHeader).toBe(false);
    expect(config.cacheComponents).toBe(false);
    expect(typeof config.headers).toBe("function");

    const rules = await config.headers!();
    const headers = new Map(
      rules.flatMap((rule) => rule.headers.map((header) => [header.key, header.value])),
    );

    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("Permissions-Policy")).toContain("camera=()");
    expect(headers.get("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains",
    );

    const csp = headers.get("Content-Security-Policy");
    expect(csp).toBeDefined();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/(?:script|style|connect|img|font)-src[^;]*\*/);
  });

  it("does not emit production-only headers outside production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    const configModule = await import("../next.config");
    const rules = await configModule.default.headers!();
    const keys = rules.flatMap((rule) => rule.headers.map((header) => header.key));

    expect(keys).not.toContain("Content-Security-Policy");
    expect(keys).not.toContain("Strict-Transport-Security");
  });
});
