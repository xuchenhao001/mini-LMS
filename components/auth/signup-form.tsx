"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, UserPlus } from "lucide-react";

import { signUpAction, type AuthFormState } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initialState: AuthFormState = {};

const inputClass =
  "h-12 rounded-xl border-brand-navy/15 bg-brand-cream/40 px-3.5 text-base placeholder:text-brand-muted/55 focus-visible:border-brand-blue focus-visible:bg-white";

export function SignupForm() {
  const [state, formAction, isPending] = useActionState(
    signUpAction,
    initialState,
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const emailError = state.fieldErrors?.email;
  const passwordError = state.fieldErrors?.password;
  const confirmError = state.fieldErrors?.confirmPassword;

  return (
    <div className="rounded-[2rem] border border-brand-line/80 bg-white p-6 shadow-[0_24px_70px_-42px_rgba(12,49,102,0.35)] sm:p-8 lg:p-9">
      <div className="mb-7">
        <p className="text-sm font-bold text-brand-blue-ink">Get started</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.035em] text-brand-navy sm:text-[2.15rem]">
          Create your student account
        </h1>
        <p className="mt-2.5 text-[0.95rem] leading-relaxed text-brand-muted">
          New accounts are student accounts. You can book your first
          consultation as soon as you are signed in.
        </p>
      </div>

      {state.error ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm leading-snug font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{state.error}</span>
        </div>
      ) : null}

      <form action={formAction} className="space-y-5" noValidate>
        <div className="space-y-2">
          <Label
            htmlFor="signup-email"
            className="text-sm font-semibold text-brand-navy"
          >
            Email address
          </Label>
          <Input
            id="signup-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? "signup-email-error" : undefined}
            className={inputClass}
          />
          {emailError ? (
            <p
              id="signup-email-error"
              className="text-sm font-medium text-destructive"
            >
              {emailError}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label
            htmlFor="signup-password"
            className="text-sm font-semibold text-brand-navy"
          >
            Password
          </Label>
          <Input
            id="signup-password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(passwordError)}
            aria-describedby={
              passwordError
                ? "signup-password-error"
                : "signup-password-hint"
            }
            className={inputClass}
          />
          {passwordError ? (
            <p
              id="signup-password-error"
              className="text-sm font-medium text-destructive"
            >
              {passwordError}
            </p>
          ) : (
            <p
              id="signup-password-hint"
              className="text-xs leading-relaxed text-brand-muted"
            >
              Use 8 or more characters.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label
            htmlFor="signup-confirm-password"
            className="text-sm font-semibold text-brand-navy"
          >
            Confirm password
          </Label>
          <Input
            id="signup-confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            aria-invalid={Boolean(confirmError)}
            aria-describedby={
              confirmError ? "signup-confirm-password-error" : undefined
            }
            className={inputClass}
          />
          {confirmError ? (
            <p
              id="signup-confirm-password-error"
              className="text-sm font-medium text-destructive"
            >
              {confirmError}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          className="mt-1 h-12 w-full text-base"
          disabled={isPending}
        >
          {isPending ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Creating account…
            </>
          ) : (
            <>
              Create account
              <UserPlus className="size-4" aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-brand-muted">
        Already have an account?{" "}
        <Link
          href="/login"
          className="font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 transition-colors hover:decoration-brand-blue-ink"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
