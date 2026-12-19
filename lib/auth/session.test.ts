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
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  getAuthContext,
  getSessionUser,
  requireAnyPermission,
  requirePermission,
  requireProfile,
} from "@/lib/auth/session";
import {
  ADMIN_ID,
  makeProfile,
  STUDENT_ID,
  TUTOR_ID,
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
  accessResult?: { data: unknown; error: { message: string } | null };
}) {
  const maybeSingle = vi
    .fn()
    .mockResolvedValue(options.profileResult ?? { data: null, error: null });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  const rpc = vi.fn().mockResolvedValue(
    options.accessResult ?? {
      data: { roles: ["student"], permissions: [] },
      error: null,
    },
  );
  const getClaims = vi
    .fn()
    .mockResolvedValue(options.claims ?? { data: null, error: null });

  const supabase = {
    auth: { getClaims },
    from,
    rpc,
  };

  mockedCreateClient.mockResolvedValue(
    supabase as unknown as Awaited<ReturnType<typeof createClient>>,
  );

  return { supabase, from, select, eq, maybeSingle, getClaims, rpc };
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
      claims: { data: { claims: { sub: STUDENT_ID } }, error: null },
    });
    await expect(getSessionUser()).resolves.toEqual({ id: STUDENT_ID, email: null });

    makeFakeSupabase({ claims: claimsFor(STUDENT_ID, 12345) });
    await expect(getSessionUser()).resolves.toEqual({ id: STUDENT_ID, email: null });
  });

  it.each([
    ["verification error", { data: { claims: { sub: STUDENT_ID } }, error: { message: "bad" } }],
    ["no data", { data: null, error: null }],
    ["no claims", { data: { claims: {} }, error: null }],
  ])("returns null when getClaims returns %s", async (_label, claims) => {
    makeFakeSupabase({ claims: claims as ClaimsResponse });
    await expect(getSessionUser()).resolves.toBeNull();
  });
});

describe("getAuthContext", () => {
  it("loads the profile and RBAC access for the caller", async () => {
    const profile = makeProfile("student");
    const fake = makeFakeSupabase({
      claims: claimsFor(),
      profileResult: { data: profile, error: null },
      accessResult: {
        data: {
          roles: ["student", "tutor"],
          permissions: [
            PERMISSIONS.consultationReadOwn,
            PERMISSIONS.scheduleReadOwn,
          ],
        },
        error: null,
      },
    });

    const context = await getAuthContext();

    expect(context).not.toBeNull();
    expect(context?.profile).toEqual({
      ...profile,
      email: "mia.chen@example.com",
    });
    expect(context?.roles).toEqual(["student", "tutor"]);
    expect(context?.permissions).toEqual([
      PERMISSIONS.consultationReadOwn,
      PERMISSIONS.scheduleReadOwn,
    ]);
    expect(fake.from).toHaveBeenCalledWith("profiles");
    expect(fake.rpc).toHaveBeenCalledWith("get_my_access");
  });

  it("returns empty access arrays when the RPC payload is malformed", async () => {
    makeFakeSupabase({
      claims: claimsFor(),
      profileResult: { data: makeProfile(), error: null },
      accessResult: { data: { roles: "admin", permissions: [1, "x"] }, error: null },
    });

    const context = await getAuthContext();

    expect(context?.roles).toEqual([]);
    expect(context?.permissions).toEqual(["x"]);
  });

  it("returns null without querying when there is no verified session", async () => {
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

  it("throws a setup error when the session has no profile row", async () => {
    makeFakeSupabase({
      claims: claimsFor(),
      profileResult: { data: null, error: null },
    });

    await expect(getAuthContext()).rejects.toThrow(/no profile row.*profile trigger/i);
  });

  it("throws when the access lookup fails", async () => {
    makeFakeSupabase({
      claims: claimsFor(),
      profileResult: { data: makeProfile(), error: null },
      accessResult: { data: null, error: { message: "rpc unavailable" } },
    });

    await expect(getAuthContext()).rejects.toThrow("Could not load your access.");
  });
});

describe("requireProfile and permission guards", () => {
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
  });

  it("returns the context when the caller has the required permission", async () => {
    makeFakeSupabase({
      claims: claimsFor(ADMIN_ID, "admin@contour.example"),
      profileResult: { data: makeProfile("admin"), error: null },
      accessResult: {
        data: {
          roles: ["admin", "student"],
          permissions: [PERMISSIONS.roleManage],
        },
        error: null,
      },
    });

    const context = await requirePermission(PERMISSIONS.roleManage);
    expect(context.roles).toEqual(["admin", "student"]);
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("redirects a caller without the permission to their first usable workspace", async () => {
    makeFakeSupabase({
      claims: claimsFor(TUTOR_ID, "priya.nair@contour.example"),
      profileResult: { data: makeProfile("tutor", { id: TUTOR_ID }), error: null },
      accessResult: {
        data: {
          roles: ["tutor"],
          permissions: [PERMISSIONS.scheduleReadOwn],
        },
        error: null,
      },
    });

    await expect(
      captureRedirect(() => requirePermission(PERMISSIONS.roleManage)),
    ).resolves.toBe("/tutor/schedule");
  });

  it("supports any-of permission guards", async () => {
    makeFakeSupabase({
      claims: claimsFor(),
      profileResult: { data: makeProfile(), error: null },
      accessResult: {
        data: {
          roles: ["student"],
          permissions: [PERMISSIONS.consultationReadOwn],
        },
        error: null,
      },
    });

    const context = await requireAnyPermission([
      PERMISSIONS.roleManage,
      PERMISSIONS.consultationReadOwn,
    ]);
    expect(context.roles).toEqual(["student"]);
  });
});
