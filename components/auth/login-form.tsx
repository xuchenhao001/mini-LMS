"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, LogIn } from "lucide-react";

import { signInAction, type AuthFormState } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initialState: AuthFormState = {};

export function LoginForm({ initialError }: { initialError?: string }) {
  const [state, formAction, isPending] = useActionState(
    signInAction,
    initialState,
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const emailError = state.fieldErrors?.email;
  const passwordError = state.fieldErrors?.password;
  const topError = state.error ?? initialError;

  return (
    <div className="rounded-[2rem] border border-brand-line/80 bg-white p-6 shadow-[0_24px_70px_-42px_rgba(12,49,102,0.35)] sm:p-8 lg:p-9">
      <div className="mb-7">
        <p className="text-sm font-bold text-brand-blue-ink">Welcome back</p>
        <h2 className="mt-2 text-3xl font-extrabold tracking-[-0.035em] text-brand-navy sm:text-[2.15rem]">
          Sign in to your account
        </h2>
        <p className="mt-2.5 text-[0.95rem] leading-relaxed text-brand-muted">
          Use the email and password you signed up with.
        </p>
      </div>

      {topError ? (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm leading-snug font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{topError}</span>
        </div>
      ) : null}

      <form action={formAction} className="space-y-5" noValidate>
        <div className="space-y-2">
          <Label
            htmlFor="login-email"
            className="text-sm font-semibold text-brand-navy"
          >
            Email address
          </Label>
          <Input
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? "login-email-error" : undefined}
            className="h-12 rounded-xl border-brand-navy/15 bg-brand-cream/40 px-3.5 text-base placeholder:text-brand-muted/55 focus-visible:border-brand-blue focus-visible:bg-white"
          />
          {emailError ? (
            <p
              id="login-email-error"
              className="text-sm font-medium text-destructive"
            >
              {emailError}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label
            htmlFor="login-password"
            className="text-sm font-semibold text-brand-navy"
          >
            Password
          </Label>
          <Input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(passwordError)}
            aria-describedby={passwordError ? "login-password-error" : undefined}
            className="h-12 rounded-xl border-brand-navy/15 bg-brand-cream/40 px-3.5 text-base placeholder:text-brand-muted/55 focus-visible:border-brand-blue focus-visible:bg-white"
          />
          {passwordError ? (
            <p
              id="login-password-error"
              className="text-sm font-medium text-destructive"
            >
              {passwordError}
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
              Signing in…
            </>
          ) : (
            <>
              Sign in
              <LogIn className="size-4" aria-hidden="true" />
            </>
          )}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-brand-muted">
        New to the Learning Hub?{" "}
        <Link
          href="/signup"
          className="font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 transition-colors hover:decoration-brand-blue-ink"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
