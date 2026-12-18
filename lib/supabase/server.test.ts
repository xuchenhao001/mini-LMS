import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(),
}));

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

const mockedCookies = vi.mocked(cookies);
const mockedCreateServerClient = vi.mocked(createServerClient);

function makeCookieStore() {
  return {
    getAll: vi.fn().mockReturnValue([
      { name: "sb-access-token", value: "token-1" },
      { name: "theme", value: "light" },
    ]),
    set: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("lib/supabase/server createClient", () => {
  it("creates a request-scoped SSR client with the publishable key, HttpOnly cookie options and cookie adapter", async () => {
    const cookieStore = makeCookieStore();
    mockedCookies.mockResolvedValue(cookieStore as never);
    const returnedClient = { auth: { marker: true } };
    mockedCreateServerClient.mockReturnValue(returnedClient as never);

    const client = await createClient();

    expect(client).toBe(returnedClient);
    expect(mockedCookies).toHaveBeenCalledTimes(1);
    expect(mockedCreateServerClient).toHaveBeenCalledTimes(1);
    expect(mockedCreateServerClient.mock.calls[0].slice(0, 2)).toEqual([
      "https://project.supabase.co",
      "sb_publishable_test",
    ]);
    expect(
      (mockedCreateServerClient.mock.calls[0][2] as { cookieOptions: unknown })
        .cookieOptions,
    ).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: false,
    });
  });

  it("marks session cookies Secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    mockedCookies.mockResolvedValue(makeCookieStore() as never);
    mockedCreateServerClient.mockReturnValue({} as never);

    await createClient();

    expect(
      (mockedCreateServerClient.mock.calls[0][2] as { cookieOptions: unknown })
        .cookieOptions,
    ).toEqual({
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: true,
    });
  });

  it("reads all request cookies and writes refreshed cookies through the cookie store", async () => {
    const cookieStore = makeCookieStore();
    mockedCookies.mockResolvedValue(cookieStore as never);
    mockedCreateServerClient.mockReturnValue({} as never);

    await createClient();
    const options = mockedCreateServerClient.mock.calls[0][2] as unknown as {
      cookies: {
        getAll: () => unknown;
        setAll: (
          cookies: { name: string; value: string; options: Record<string, unknown> }[],
          headers: Record<string, string>,
        ) => void;
      };
    };

    expect(options.cookies.getAll()).toEqual([
      { name: "sb-access-token", value: "token-1" },
      { name: "theme", value: "light" },
    ]);

    options.cookies.setAll(
      [
        {
          name: "sb-access-token",
          value: "refreshed",
          options: { path: "/", sameSite: "lax" },
        },
      ],
      { "Cache-Control": "private, no-store" },
    );

    expect(cookieStore.set).toHaveBeenCalledWith(
      "sb-access-token",
      "refreshed",
      { path: "/", sameSite: "lax" },
    );
  });

  it("swallows cookie write failures from Server Components (proxy handles refresh writes)", async () => {
    const cookieStore = makeCookieStore();
    cookieStore.set.mockImplementation(() => {
      throw new Error("Cookies can only be modified in a Server Action or Route Handler");
    });
    mockedCookies.mockResolvedValue(cookieStore as never);
    mockedCreateServerClient.mockReturnValue({} as never);

    await createClient();
    const options = mockedCreateServerClient.mock.calls[0][2] as unknown as {
      cookies: {
        setAll: (
          cookies: { name: string; value: string; options: Record<string, unknown> }[],
        ) => void;
      };
    };

    expect(() =>
      options.cookies.setAll([
        { name: "sb-access-token", value: "refreshed", options: { path: "/" } },
      ]),
    ).not.toThrow();
    expect(cookieStore.set).toHaveBeenCalledTimes(1);
  });

  it("throws a helpful error when Supabase env variables are missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const cookieStore = makeCookieStore();
    mockedCookies.mockResolvedValue(cookieStore as never);

    await expect(createClient()).rejects.toThrow(
      "Missing Supabase environment variables.",
    );
    expect(mockedCookies).toHaveBeenCalledTimes(1);
    expect(mockedCreateServerClient).not.toHaveBeenCalled();
  });
});
