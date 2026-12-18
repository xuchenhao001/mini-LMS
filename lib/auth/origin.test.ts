import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getConfiguredSiteOrigin,
  resolveSiteOrigin,
} from "@/lib/auth/origin";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getConfiguredSiteOrigin", () => {
  it("returns null when NEXT_PUBLIC_SITE_URL is missing, blank or invalid", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(getConfiguredSiteOrigin()).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "   ");
    expect(getConfiguredSiteOrigin()).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "not a url");
    expect(getConfiguredSiteOrigin()).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "javascript:alert(1)");
    expect(getConfiguredSiteOrigin()).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "ftp://app.example");
    expect(getConfiguredSiteOrigin()).toBeNull();
  });

  it("normalises a valid http(s) URL to its origin", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", " https://lms.example/some/path?x=1 ");
    expect(getConfiguredSiteOrigin()).toBe("https://lms.example");

    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000/");
    expect(getConfiguredSiteOrigin()).toBe("http://localhost:3000");
  });
});

describe("resolveSiteOrigin", () => {
  it("prefers the configured site origin over the request origin", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://lms.example");
    expect(resolveSiteOrigin("https://preview.example")).toBe(
      "https://lms.example",
    );
  });

  it("uses a valid request origin when no site URL is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(resolveSiteOrigin("https://app.example/path")).toBe(
      "https://app.example",
    );
  });

  it.each([null, undefined, "", "not a url", "javascript:alert(1)"])(
    "falls back to localhost for unusable request origin %j",
    (requestOrigin) => {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
      expect(resolveSiteOrigin(requestOrigin)).toBe("http://localhost:3000");
    },
  );
});
