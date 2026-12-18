import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { redirectMock, headersMock } = vi.hoisted(() => ({
  redirectMock: vi.fn(),
  headersMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("next/headers", () => ({
  headers: headersMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

import { createClient } from "@/lib/supabase/server";
import {
  signInAction,
  signOutAction,
  signUpAction,
  type AuthFormState,
} from "@/lib/auth/actions";

const mockedCreateClient = vi.mocked(createClient);

class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super(`NEXT_REDIRECT:${url}`);
  }
}

type AuthMocks = {
  signInWithPassword: ReturnType<typeof vi.fn>;
  signUp: ReturnType<typeof vi.fn>;
  signOut: ReturnType<typeof vi.fn>;
};

function mockSupabase(overrides: Partial<AuthMocks> = {}): AuthMocks {
  const auth: AuthMocks = {
    signInWithPassword: vi
      .fn()
      .mockResolvedValue({ data: {}, error: null }),
    signUp: vi.fn().mockResolvedValue({
      data: { session: {}, user: {} },
      error: null,
    }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    ...overrides,
  };

  mockedCreateClient.mockResolvedValue({
    auth,
  } as unknown as Awaited<ReturnType<typeof createClient>>);

  return auth;
}

function formData(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    data.set(key, value);
  }
  return data;
}

async function runAction(
  action: () => Promise<AuthFormState | void>,
): Promise<{ redirect?: string; state?: AuthFormState }> {
  try {
    const state = await action();
    return { state: state ?? undefined };
  } catch (error) {
    if (error instanceof RedirectSignal) return { redirect: error.url };
    throw error;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  redirectMock.mockImplementation((url: string) => {
    throw new RedirectSignal(url);
  });
  headersMock.mockResolvedValue(
    new Headers({ origin: "https://app.example" }) as Awaited<
      ReturnType<typeof headersMock>
    >,
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("signInAction", () => {
  it("validates missing fields without creating a Supabase client", async () => {
    const result = await runAction(() =>
      signInAction({}, formData({ email: "", password: "" })),
    );

    expect(result.redirect).toBeUndefined();
    expect(result.state).toEqual({
      error: "Check the highlighted fields.",
      fieldErrors: {
        email: "Enter a valid email address.",
        password: "Enter your password.",
      },
    });
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });

  it("rejects a malformed email address", async () => {
    const result = await runAction(() =>
      signInAction(
        {},
        formData({ email: "not-an-email", password: "some-password" }),
      ),
    );

    expect(result.state?.fieldErrors?.email).toBe("Enter a valid email address.");
    expect(result.state?.fieldErrors?.password).toBeUndefined();
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });

  it("normalises the email, trims whitespace, and keeps the password untouched", async () => {
    const auth = mockSupabase();

    const result = await runAction(() =>
      signInAction(
        {},
        formData({
          email: "  MIA.Chen@Example.COM  ",
          password: "  pass word  ",
        }),
      ),
    );

    expect(result.redirect).toBe("/dashboard");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "mia.chen@example.com",
      password: "  pass word  ",
    });
  });

  it.each([
    [
      "invalid credentials code",
      { code: "invalid_credentials", message: "Invalid login credentials" },
      "That email and password combination is not correct.",
    ],
    [
      "invalid credentials message only",
      { message: "Invalid login credentials" },
      "That email and password combination is not correct.",
    ],
    [
      "unconfirmed email",
      { code: "email_not_confirmed", message: "Email not confirmed" },
      "Confirm your email address before signing in. Check your inbox for the confirmation link.",
    ],
    [
      "invalid email address",
      { code: "email_address_invalid", message: 'Email address "mia@example.com" is invalid' },
      "Enter a valid email address.",
    ],
    [
      "unauthorized email address",
      { code: "email_address_not_authorized", message: "Email address not authorized" },
      "That email address cannot be used to sign up. Try a different email address.",
    ],
    [
      "rate limit",
      { code: "over_request_rate_limit", message: "Request rate limit reached" },
      "Too many attempts. Wait a minute and try again.",
    ],
    [
      "rate limit message only",
      { message: "Request rate limit reached" },
      "Too many attempts. Wait a minute and try again.",
    ],
    [
      "unreachable auth service",
      { name: "AuthRetryableFetchError", message: "fetch failed" },
      "The authentication service is unavailable. Check that Supabase is running and try again.",
    ],
    [
      "unknown error",
      { code: "unexpected_failure", message: "Something exploded" },
      "We could not complete that request. Try again.",
    ],
  ])("maps %s to a friendly error and does not redirect", async (_label, error, expected) => {
    mockSupabase({
      signInWithPassword: vi.fn().mockResolvedValue({ data: null, error }),
    });

    const result = await runAction(() =>
      signInAction(
        {},
        formData({ email: "mia@example.com", password: "some-password" }),
      ),
    );

    expect(result.redirect).toBeUndefined();
    expect(result.state).toEqual({ error: expected });
    expect(redirectMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      "Sign-in failed:",
      (error as { code?: string }).code,
      (error as { message?: string }).message,
    );
  });
});

describe("signUpAction", () => {
  it("requires every field and reports each missing value", async () => {
    const result = await runAction(() =>
      signUpAction({}, formData({ email: "", password: "", confirmPassword: "" })),
    );

    expect(result.state).toEqual({
      error: "Check the highlighted fields.",
      fieldErrors: {
        email: "Enter a valid email address.",
        password: "Use at least 8 characters.",
        confirmPassword: "Re-enter your password.",
      },
    });
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });

  it("rejects passwords shorter than 8 or longer than 72 characters", async () => {
    mockSupabase();

    const short = await runAction(() =>
      signUpAction(
        {},
        formData({
          email: "new@example.com",
          password: "short",
          confirmPassword: "short",
        }),
      ),
    );
    const long = await runAction(() =>
      signUpAction(
        {},
        formData({
          email: "new@example.com",
          password: "p".repeat(73),
          confirmPassword: "p".repeat(73),
        }),
      ),
    );

    expect(short.state?.fieldErrors?.password).toBe("Use at least 8 characters.");
    expect(long.state?.fieldErrors?.password).toBe("Use 72 characters or fewer.");
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });

  it("reports mismatched passwords under the confirmation field", async () => {
    mockSupabase();

    const result = await runAction(() =>
      signUpAction(
        {},
        formData({
          email: "new@example.com",
          password: "correct-horse",
          confirmPassword: "battery-staple",
        }),
      ),
    );

    expect(result.state?.fieldErrors?.confirmPassword).toBe(
      "Passwords do not match.",
    );
    expect(result.state?.fieldErrors?.password).toBeUndefined();
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });

  it("creates the account, sends the PKCE callback redirect, and signs the user in immediately when a session is returned", async () => {
    const auth = mockSupabase();

    const result = await runAction(() =>
      signUpAction(
        {},
        formData({
          email: "  New.Student@Example.com ",
          password: "correct-horse",
          confirmPassword: "correct-horse",
        }),
      ),
    );

    expect(result.redirect).toBe("/dashboard");
    expect(auth.signUp).toHaveBeenCalledWith({
      email: "new.student@example.com",
      password: "correct-horse",
      options: {
        emailRedirectTo: "https://app.example/auth/callback?next=/dashboard",
      },
    });
  });

  it("prefers NEXT_PUBLIC_SITE_URL over the request Origin header for the callback redirect", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://lms.example");
    const auth = mockSupabase();

    await runAction(() =>
      signUpAction(
        {},
        formData({
          email: "new@example.com",
          password: "correct-horse",
          confirmPassword: "correct-horse",
        }),
      ),
    );

    expect(auth.signUp.mock.calls[0][0].options.emailRedirectTo).toBe(
      "https://lms.example/auth/callback?next=/dashboard",
    );
    expect(headersMock).not.toHaveBeenCalled();
  });

  it("falls back to the local development origin when no Origin header is sent", async () => {
    headersMock.mockResolvedValue(
      new Headers() as Awaited<ReturnType<typeof headersMock>>,
    );
    const auth = mockSupabase();

    await runAction(() =>
      signUpAction(
        {},
        formData({
          email: "new@example.com",
          password: "correct-horse",
          confirmPassword: "correct-horse",
        }),
      ),
    );

    expect(auth.signUp.mock.calls[0][0].options.emailRedirectTo).toBe(
      "http://localhost:3000/auth/callback?next=/dashboard",
    );
  });

  it("redirects to the check-email state when email confirmation is required", async () => {
    mockSupabase({
      signUp: vi.fn().mockResolvedValue({
        data: { session: null, user: { id: "new-user" } },
        error: null,
      }),
    });

    const result = await runAction(() =>
      signUpAction(
        {},
        formData({
          email: "new@example.com",
          password: "correct-horse",
          confirmPassword: "correct-horse",
        }),
      ),
    );

    expect(result.redirect).toBe("/signup?status=check-email");
  });

  it.each([
    [
      "an existing account",
      { code: "user_already_exists", message: "User already registered" },
      "An account with this email already exists. Try signing in instead.",
    ],
    [
      "a weak password rejection",
      { code: "weak_password", message: "Password should be stronger" },
      "Choose a stronger password with at least 8 characters.",
    ],
    [
      "disabled sign-ups",
      { code: "signup_disabled", message: "Signups not allowed" },
      "New sign-ups are disabled for this project.",
    ],
    [
      "email rate limiting",
      { code: "over_email_send_rate_limit", message: "Email rate limit exceeded" },
      "Too many confirmation emails requested. Wait a while and try again.",
    ],
    [
      "email rate limiting message only",
      { message: "Email rate limit exceeded" },
      "Too many confirmation emails requested. Wait a while and try again.",
    ],
    [
      "request rate limiting",
      { code: "over_request_rate_limit", message: "Request rate limit reached" },
      "Too many attempts. Wait a minute and try again.",
    ],
    [
      "a non-email validation failure",
      { code: "validation_failed", message: "Password is too weak" },
      "We could not complete that request. Try again.",
    ],
    [
      "a network failure",
      { name: "AuthRetryableFetchError", message: "fetch failed" },
      "The authentication service is unavailable. Check that Supabase is running and try again.",
    ],
  ])("maps %s to a friendly error without redirecting", async (_label, error, expected) => {
    mockSupabase({
      signUp: vi.fn().mockResolvedValue({ data: null, error }),
    });

    const result = await runAction(() =>
      signUpAction(
        {},
        formData({
          email: "new@example.com",
          password: "correct-horse",
          confirmPassword: "correct-horse",
        }),
      ),
    );

    expect(result.redirect).toBeUndefined();
    expect(result.state).toEqual({ error: expected });
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      "invalid email address",
      { code: "email_address_invalid", message: 'Email address "a@example.com" is invalid' },
      "Enter a valid email address.",
    ],
    [
      "unauthorized email address",
      { code: "email_address_not_authorized", message: "Email address not authorized" },
      "That email address cannot be used to sign up. Try a different email address.",
    ],
    [
      "email validation failure",
      { code: "validation_failed", message: "EMAIL address could not be validated" },
      "Enter a valid email address.",
    ],
  ])(
    "reports %s under the email field",
    async (_label, error, expected) => {
      mockSupabase({
        signUp: vi.fn().mockResolvedValue({ data: null, error }),
      });

      const result = await runAction(() =>
        signUpAction(
          {},
          formData({
            email: "new@example.com",
            password: "correct-horse",
            confirmPassword: "correct-horse",
          }),
        ),
      );

      expect(result.redirect).toBeUndefined();
      expect(result.state).toEqual({
        error: "Check the highlighted fields.",
        fieldErrors: { email: expected },
      });
      expect(redirectMock).not.toHaveBeenCalled();
    },
  );
});

describe("signOutAction", () => {
  it("signs out once and redirects to the landing page", async () => {
    const auth = mockSupabase();

    const result = await runAction(() => signOutAction());

    expect(result.redirect).toBe("/");
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(auth.signOut).toHaveBeenCalledWith();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("still clears the local session and redirects when the Auth server sign-out fails", async () => {
    const signOut = vi
      .fn()
      .mockResolvedValueOnce({
        error: { code: "request_timeout", message: "fetch failed" },
      })
      .mockResolvedValueOnce({ error: null });
    mockSupabase({ signOut });

    const result = await runAction(() => signOutAction());

    expect(result.redirect).toBe("/");
    expect(signOut).toHaveBeenNthCalledWith(1);
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: "local" });
    expect(console.error).toHaveBeenCalledWith(
      "Sign-out failed:",
      "request_timeout",
      "fetch failed",
    );
  });
});
