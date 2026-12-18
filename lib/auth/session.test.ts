import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { redirectMock } = vi.hoisted(() => ({
  redirectMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

import { createClient } from "@/lib/supabase/server";
import {
  getAuthContext,
  getSessionUser,
  requireAdmin,
  requireProfile,
} from "@/lib/auth/session";
import {
  ADMIN_ID,
  makeProfile,
  STUDENT_ID,
} from "@/tests/helpers/fixtures";

const mockedCreateClient = vi.mocked(createClient);

class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super(`NEXT_REDIRECT:${url}`);
  }
}

type ClaimsResponse = {
  data: { claims: Record<string, unknown> } | null;
  error: { message: string } | null;
};

function makeFakeSupabase(options: {
  claims?: ClaimsResponse;
  profileResult?: { data: unknown; error: { message: string } | null };
}) {
  const maybeSingle = vi
    .fn()
    .mockResolvedValue(options.profileResult ?? { data: null, error: null });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  const getClaims = vi
    .fn()
    .mockResolvedValue(options.claims ?? { data: null, error: null });

  const supabase = {
    auth: { getClaims },
    from,
  };

  mockedCreateClient.mockResolvedValue(
    supabase as unknown as Awaited<ReturnType<typeof createClient>>,
  );

  return { supabase, from, select, eq, maybeSingle, getClaims };
}

function claimsFor(
  sub: string | undefined = STUDENT_ID,
  email: unknown = "mia.chen@example.com",
): ClaimsResponse {
  return {
    data: {
      claims: {
        ...(sub ? { sub } : {}),
        ...(email === undefined ? {} : { email }),
      },
    },
    error: null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  redirectMock.mockImplementation((url: string) => {
    throw new RedirectSignal(url);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function captureRedirect(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    if (error instanceof RedirectSignal) return error.url;
    throw error;
  }
  throw new Error("Expected a redirect, but the action resolved.");
}

describe("getSessionUser", () => {
  it("returns the verified claims identity", async () => {
    const fake = makeFakeSupabase({ claims: claimsFor() });

    await expect(getSessionUser()).resolves.toEqual({
      id: STUDENT_ID,
      email: "mia.chen@example.com",
    });
    expect(fake.getClaims).toHaveBeenCalledTimes(1);
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("returns a null email when the claim is missing or not a string", async () => {
    makeFakeSupabase({
      claims: {
        data: { claims: { sub: STUDENT_ID } },
        error: null,
      },
    });
    await expect(getSessionUser()).resolves.toEqual({
      id: STUDENT_ID,
      email: null,
    });

    makeFakeSupabase({ claims: claimsFor(STUDENT_ID, 12345) });
    await expect(getSessionUser()).resolves.toEqual({
      id: STUDENT_ID,
      email: null,
    });
  });

  it("returns null when claims verification reports an error even if claims are present", async () => {
    makeFakeSupabase({
      claims: { data: { claims: { sub: STUDENT_ID } }, error: { message: "bad jwt" } },
    });

    await expect(getSessionUser()).resolves.toBeNull();
  });

  it.each([
    ["no data", { data: null, error: null }],
    ["no claims", { data: { claims: {} }, error: null }],
    ["no subject", { data: { claims: { email: "mia@example.com" } }, error: null }],
  ])("returns null when getClaims returns %s", async (_label, claims) => {
    makeFakeSupabase({ claims: claims as ClaimsResponse });
    await expect(getSessionUser()).resolves.toBeNull();
  });
});

describe("getAuthContext", () => {
  it("loads the caller's profile through RLS and returns the full context", async () => {
    const profile = makeProfile("student");
    const fake = makeFakeSupabase({
      claims: claimsFor(),
      profileResult: { data: profile, error: null },
    });

    const context = await getAuthContext();

    expect(context).not.toBeNull();
    expect(context?.user).toEqual({
      id: STUDENT_ID,
      email: "mia.chen@example.com",
    });
    expect(context?.profile).toEqual({
      ...profile,
      email: "mia.chen@example.com",
    });
    expect(fake.from).toHaveBeenCalledWith("profiles");
    expect(fake.select).toHaveBeenCalledWith("*");
    expect(fake.eq).toHaveBeenCalledWith("id", STUDENT_ID);
    expect(fake.maybeSingle).toHaveBeenCalledTimes(1);
  });

  it("preserves the admin role from the profile row", async () => {
    const fake = makeFakeSupabase({
      claims: claimsFor(ADMIN_ID, "admin@contour.example"),
      profileResult: { data: makeProfile("admin"), error: null },
    });

    const context = await getAuthContext();

    expect(context?.profile.role).toBe("admin");
    expect(fake.eq).toHaveBeenCalledWith("id", ADMIN_ID);
  });

  it("returns a null email when the claim is not a string", async () => {
    makeFakeSupabase({
      claims: claimsFor(STUDENT_ID, null),
      profileResult: { data: makeProfile(), error: null },
    });

    const context = await getAuthContext();

    expect(context?.user.email).toBeNull();
    expect(context?.profile.email).toBeNull();
  });

  it("returns null without querying profiles when there is no verified session", async () => {
    const fake = makeFakeSupabase({
      claims: { data: null, error: { message: "expired" } },
    });

    await expect(getAuthContext()).resolves.toBeNull();
    expect(fake.from).not.toHaveBeenCalled();
  });

  it("throws and logs when the profile query fails", async () => {
    makeFakeSupabase({
      claims: claimsFor(),
      profileResult: { data: null, error: { message: "permission denied" } },
    });

    await expect(getAuthContext()).rejects.toThrow("Could not load your profile.");
    expect(console.error).toHaveBeenCalledWith(
      "Could not load profile:",
      "permission denied",
    );
  });

  it("throws a setup-oriented error when the session has no profile row", async () => {
    makeFakeSupabase({
      claims: claimsFor(),
      profileResult: { data: null, error: null },
    });

    await expect(getAuthContext()).rejects.toThrow(
      /no profile row.*profile trigger/i,
    );
  });
});

describe("requireProfile", () => {
  it("returns the context for a signed-in user", async () => {
    makeFakeSupabase({
      claims: claimsFor(),
      profileResult: { data: makeProfile(), error: null },
    });

    const context = await requireProfile();

    expect(context.user.id).toBe(STUDENT_ID);
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("redirects signed-out visitors to /login", async () => {
    makeFakeSupabase({ claims: { data: null, error: null } });

    await expect(captureRedirect(() => requireProfile())).resolves.toBe("/login");
    expect(redirectMock).toHaveBeenCalledWith("/login");
  });
});

describe("requireAdmin", () => {
  it("returns the context for an admin", async () => {
    makeFakeSupabase({
      claims: claimsFor(ADMIN_ID, "admin@contour.example"),
      profileResult: { data: makeProfile("admin"), error: null },
    });

    const context = await requireAdmin();

    expect(context.profile.role).toBe("admin");
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("redirects a student to /dashboard", async () => {
    makeFakeSupabase({
      claims: claimsFor(),
      profileResult: { data: makeProfile("student"), error: null },
    });

    await expect(captureRedirect(() => requireAdmin())).resolves.toBe(
      "/dashboard",
    );
    expect(redirectMock).toHaveBeenCalledWith("/dashboard");
  });

  it("redirects a signed-out visitor to /login", async () => {
    makeFakeSupabase({ claims: { data: null, error: null } });

    await expect(captureRedirect(() => requireAdmin())).resolves.toBe(
      "/login",
    );
  });
});
