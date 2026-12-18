"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { firstFieldError, zodFieldErrors } from "@/lib/consultations/validation";
import { getConfiguredSiteOrigin, resolveSiteOrigin } from "@/lib/auth/origin";
import { createClient } from "@/lib/supabase/server";

export type AuthFormState = {
  error?: string;
  fieldErrors?: Record<string, string | undefined>;
};

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address.").max(254, "Email is too long."));

const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use 72 characters or fewer.");

const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
});

const signUpSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Re-enter your password."),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

const EMAIL_ADDRESS_NOT_AUTHORIZED_MESSAGE =
  "That email address cannot be used to sign up. Try a different email address.";

/** Maps Supabase email-address rejections to a message shown under the email field. */
function emailFieldErrorFor(error: {
  code?: string;
  message?: string;
}): string | null {
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();

  if (
    code === "email_address_invalid" ||
    (code === "validation_failed" && message.includes("email"))
  ) {
    return "Enter a valid email address.";
  }
  if (code === "email_address_not_authorized") {
    return EMAIL_ADDRESS_NOT_AUTHORIZED_MESSAGE;
  }
  return null;
}

function mapAuthError(error: {
  code?: string;
  message?: string;
  name?: string;
}): string {
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();

  if (error.name === "AuthRetryableFetchError" || message.includes("fetch failed")) {
    return "The authentication service is unavailable. Check that Supabase is running and try again.";
  }
  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return "That email and password combination is not correct.";
  }
  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "Confirm your email address before signing in. Check your inbox for the confirmation link.";
  }
  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    message.includes("already registered") ||
    message.includes("already been registered")
  ) {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (code === "weak_password" || message.includes("password should be")) {
    return "Choose a stronger password with at least 8 characters.";
  }
  const emailError = emailFieldErrorFor(error);
  if (emailError) return emailError;
  if (
    code === "over_email_send_rate_limit" ||
    message.includes("email rate limit")
  ) {
    return "Too many confirmation emails requested. Wait a while and try again.";
  }
  if (code === "over_request_rate_limit" || message.includes("rate limit")) {
    return "Too many attempts. Wait a minute and try again.";
  }
  if (code === "signup_disabled") {
    return "New sign-ups are disabled for this project.";
  }

  return "We could not complete that request. Try again.";
}

function fieldErrorsFor(
  error: z.ZodError,
  fields: string[],
): Record<string, string | undefined> {
  const errors = zodFieldErrors(error);
  return Object.fromEntries(
    fields.map((field) => [field, firstFieldError(errors, field)]),
  );
}

async function getRequestOrigin(): Promise<string> {
  const configured = getConfiguredSiteOrigin();
  if (configured) return configured;

  const headerStore = await headers();
  return resolveSiteOrigin(headerStore.get("origin"));
}

export async function signInAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = signInSchema.safeParse({
    email: readString(formData, "email"),
    password: readString(formData, "password"),
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsFor(parsed.error, ["email", "password"]),
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    console.error("Sign-in failed:", error.code, error.message);
    return { error: mapAuthError(error) };
  }

  redirect("/dashboard");
}

export async function signUpAction(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = signUpSchema.safeParse({
    email: readString(formData, "email"),
    password: readString(formData, "password"),
    confirmPassword: readString(formData, "confirmPassword"),
  });

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsFor(parsed.error, [
        "email",
        "password",
        "confirmPassword",
      ]),
    };
  }

  const origin = await getRequestOrigin();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=/dashboard`,
    },
  });

  if (error) {
    console.error("Sign-up failed:", error.code, error.message);
    const emailError = emailFieldErrorFor(error);
    if (emailError) {
      return {
        error: "Check the highlighted fields.",
        fieldErrors: { email: emailError },
      };
    }
    return { error: mapAuthError(error) };
  }

  // With email confirmation disabled (the local default), Supabase returns a
  // session immediately. Otherwise the user confirms by email first.
  if (data.session) {
    redirect("/dashboard");
  }

  redirect("/signup?status=check-email");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    console.error("Sign-out failed:", error.code, error.message);
    // If the Auth server is unreachable, still clear the local session cookies
    // so the browser is not left in a half-signed-in state.
    await supabase.auth.signOut({ scope: "local" });
  }

  redirect("/");
}
