import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

import { createClient } from "@/lib/supabase/server";
import { GET } from "@/app/auth/callback/route";

const mockedCreateClient = vi.mocked(createClient);

function mockExchange(result: { error: { code?: string; message: string } | null }) {
  const exchangeCodeForSession = vi.fn().mockResolvedValue({
    data: result.error ? null : { session: {}, user: {} },
    error: result.error,
  });

  mockedCreateClient.mockResolvedValue({
    auth: { exchangeCodeForSession },
  } as unknown as Awaited<ReturnType<typeof createClient>>);

  return exchangeCodeForSession;
}

function callbackRequest(url: string): NextRequest {
  return new NextRequest(url, { method: "GET" });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /auth/callback", () => {
  it("redirects to the login error state when the code is missing or empty", async () => {
    for (const url of [
      "http://localhost:3000/auth/callback",
      "http://localhost:3000/auth/callback?code=",
    ]) {
      const response = await GET(callbackRequest(url));

      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(
        "http://localhost:3000/login?error=confirmation",
      );
    }
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });

  it("exchanges the code and redirects to the default dashboard", async () => {
    const exchange = mockExchange({ error: null });

    const response = await GET(
      callbackRequest("http://localhost:3000/auth/callback?code=pkce-code"),
    );

    expect(exchange).toHaveBeenCalledWith("pkce-code");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/dashboard",
    );
  });

  it("preserves a safe relative next path, including its query string", async () => {
    mockExchange({ error: null });

    const response = await GET(
      callbackRequest(
        "http://localhost:3000/auth/callback?code=abc&next=%2Fconsultations%2Fnew%3Ffrom%3Demail",
      ),
    );

    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/consultations/new?from=email",
    );
  });

  it("builds redirects from the request origin", async () => {
    mockExchange({ error: null });

    const response = await GET(
      callbackRequest(
        "https://lms.example/auth/callback?code=abc&next=%2Fadmin",
      ),
    );

    expect(response.headers.get("location")).toBe("https://lms.example/admin");
  });

  it.each([
    "https://evil.example/steal",
    "//evil.example/steal",
    "/\\evil.example",
    "javascript:alert(1)",
    // Tabs/newlines are stripped by URL parsing and would become "//evil.example".
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    // Dot-segment resolution would turn these into "//evil.example".
    "/.//evil.example",
    "/a/..//evil.example",
    "/%2e%2e//evil.example",
  ])("rejects an unsafe next target %j and falls back to the dashboard", async (next) => {
    mockExchange({ error: null });
    const params = new URLSearchParams({ code: "abc", next });

    const response = await GET(
      callbackRequest(`http://localhost:3000/auth/callback?${params}`),
    );

    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/dashboard",
    );
  });

  it("uses NEXT_PUBLIC_SITE_URL for redirects when configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://lms.example");
    mockExchange({ error: null });

    const ok = await GET(
      callbackRequest("http://localhost:3000/auth/callback?code=abc&next=%2Fadmin"),
    );
    const failed = await GET(
      callbackRequest("http://localhost:3000/auth/callback"),
    );

    expect(ok.headers.get("location")).toBe("https://lms.example/admin");
    expect(failed.headers.get("location")).toBe(
      "https://lms.example/login?error=confirmation",
    );
  });

  it("redirects to the login error state and logs when the code exchange fails", async () => {
    mockExchange({
      error: { code: "invalid_grant", message: "code verifier mismatch" },
    });

    const response = await GET(
      callbackRequest("http://localhost:3000/auth/callback?code=expired"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/login?error=confirmation",
    );
    expect(console.error).toHaveBeenCalledWith(
      "Auth callback exchange failed:",
      "invalid_grant",
      "code verifier mismatch",
    );
  });
});
