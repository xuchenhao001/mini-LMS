import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(),
}));

import { createServerClient } from "@supabase/ssr";
import { updateSession } from "@/lib/supabase/proxy";

const mockedCreateServerClient = vi.mocked(createServerClient);

type CookieAdapter = {
  cookieOptions: Record<string, unknown>;
  cookies: {
    getAll: () => { name: string; value: string }[];
    setAll: (
      cookiesToSet: {
        name: string;
        value: string;
        options: Record<string, unknown>;
      }[],
      headers: Record<string, string>,
    ) => void;
  };
};

let adapter: CookieAdapter;
let getClaims: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  getClaims = vi.fn().mockResolvedValue({ data: { claims: null }, error: null });

  mockedCreateServerClient.mockImplementation(((_url: string, _key: string, options: CookieAdapter) => {
    adapter = options;
    return { auth: { getClaims } };
  }) as never);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("updateSession (proxy session refresh)", () => {
  it("throws a helpful error when Supabase env variables are missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");

    await expect(
      updateSession(new NextRequest("http://localhost:3000/dashboard")),
    ).rejects.toThrow("Missing Supabase environment variables.");
    expect(mockedCreateServerClient).not.toHaveBeenCalled();
  });

  it("verifies claims once with the publishable key and returns a response when nothing is refreshed", async () => {
    const request = new NextRequest("http://localhost:3000/dashboard", {
      headers: { cookie: "sb-access-token=existing; theme=light" },
    });

    const response = await updateSession(request);

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(mockedCreateServerClient.mock.calls[0].slice(0, 2)).toEqual([
      "https://project.supabase.co",
      "sb_publishable_test",
    ]);
    expect(adapter.cookieOptions).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: false,
    });
    expect(adapter.cookies.getAll()).toEqual([
      { name: "sb-access-token", value: "existing" },
      { name: "theme", value: "light" },
    ]);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("marks refreshed session cookies Secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    await updateSession(new NextRequest("https://lms.example/dashboard"));

    expect(mockedCreateServerClient.mock.calls[0][2]).toMatchObject({
      cookieOptions: {
        path: "/",
        sameSite: "lax",
        httpOnly: true,
        secure: true,
      },
    });
  });

  it("copies refreshed cookies and cache headers to the response and the downstream request", async () => {
    let cookiesAfterSetAll: { name: string; value: string }[] = [];
    getClaims.mockImplementation(async () => {
      adapter.cookies.setAll(
        [
          {
            name: "sb-access-token",
            value: "refreshed-access",
            options: { path: "/", sameSite: "lax" },
          },
          {
            name: "sb-refresh-token",
            value: "refreshed-refresh",
            options: { path: "/", sameSite: "lax" },
          },
        ],
        {
          "Cache-Control":
            "private, no-cache, no-store, must-revalidate, max-age=0",
          Expires: "0",
          Pragma: "no-cache",
        },
      );
      cookiesAfterSetAll = adapter.cookies.getAll();
      return { data: { claims: { sub: "user-1" } }, error: null };
    });
    const request = new NextRequest("http://localhost:3000/dashboard", {
      headers: { cookie: "sb-access-token=expired; sb-refresh-token=old" },
    });

    const response = await updateSession(request);

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(cookiesAfterSetAll).toEqual([
      { name: "sb-access-token", value: "refreshed-access" },
      { name: "sb-refresh-token", value: "refreshed-refresh" },
    ]);

    const setCookies = response.headers.getSetCookie();
    expect(setCookies).toHaveLength(2);
    expect(setCookies[0]).toContain("sb-access-token=refreshed-access");
    expect(setCookies[0]).toContain("Path=/");
    expect(setCookies[1]).toContain("sb-refresh-token=refreshed-refresh");

    expect(response.headers.get("cache-control")).toBe(
      "private, no-cache, no-store, must-revalidate, max-age=0",
    );
    expect(response.headers.get("expires")).toBe("0");
    expect(response.headers.get("pragma")).toBe("no-cache");
  });

  it("returns the last response built by setAll when cookies are refreshed more than once", async () => {
    getClaims.mockImplementation(async () => {
      adapter.cookies.setAll(
        [{ name: "sb-access-token", value: "first", options: { path: "/" } }],
        {},
      );
      adapter.cookies.setAll(
        [{ name: "sb-access-token", value: "second", options: { path: "/" } }],
        {},
      );
      return { data: { claims: { sub: "user-1" } }, error: null };
    });

    const response = await updateSession(
      new NextRequest("http://localhost:3000/dashboard"),
    );

    const setCookies = response.headers.getSetCookie();
    expect(setCookies).toHaveLength(1);
    expect(setCookies[0]).toContain("sb-access-token=second");
  });
});
