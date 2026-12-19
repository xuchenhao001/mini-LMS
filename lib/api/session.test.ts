import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session", () => ({
  getAuthContext: vi.fn(),
}));

import { getAuthContext, type AuthContext } from "@/lib/auth/session";
import { requireApiContext } from "@/lib/api/session";
import { makeProfile, makeUser } from "@/tests/helpers/fixtures";

const mockedGetAuthContext = vi.mocked(getAuthContext);

function makeContext(): AuthContext {
  const user = makeUser();
  return {
    supabase: {} as AuthContext["supabase"],
    user,
    profile: { ...makeProfile("student"), email: user.email },
    roles: ["student"],
    permissions: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("requireApiContext", () => {
  it("returns the verified context and no error response", async () => {
    const context = makeContext();
    mockedGetAuthContext.mockResolvedValue(context);

    const result = await requireApiContext();

    expect(result.response).toBeNull();
    expect(result.context).toBe(context);
  });

  it("returns a JSON 401 with no-store headers when there is no session", async () => {
    mockedGetAuthContext.mockResolvedValue(null);

    const result = await requireApiContext();

    expect(result.context).toBeNull();
    expect(result.response?.status).toBe(401);
    expect(result.response?.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );
    expect(result.response?.headers.get("vary")).toBe("Cookie");
    await expect(result.response?.json()).resolves.toEqual({
      error: { code: "unauthenticated", message: "Sign in to continue." },
    });
  });

  it("returns a generic JSON 500 and logs when loading the auth context throws", async () => {
    mockedGetAuthContext.mockRejectedValue(new Error("database unavailable"));

    const result = await requireApiContext();

    expect(result.context).toBeNull();
    expect(result.response?.status).toBe(500);
    await expect(result.response?.json()).resolves.toEqual({
      error: {
        code: "internal_error",
        message: "Could not verify your session. Try signing in again.",
      },
    });
    expect(console.error).toHaveBeenCalledWith(
      "API auth context failed:",
      expect.any(Error),
    );
  });
});
