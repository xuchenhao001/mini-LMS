import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MailCheck } from "lucide-react";

import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import { Button } from "@/components/ui/button";
import { getSessionUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Create account",
  description:
    "Create a Contour student account to book and manage consultations.",
};

type SignupPageProps = {
  searchParams: Promise<{ status?: string | string[] }>;
};

export default async function SignupPage({ searchParams }: SignupPageProps) {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");

  const params = await searchParams;
  const awaitingEmail = params.status === "check-email";

  return (
    <AuthShell>
      {awaitingEmail ? (
        <div className="rounded-[2rem] border border-brand-line/80 bg-white p-7 shadow-[0_24px_70px_-42px_rgba(12,49,102,0.35)] sm:p-9">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-brand-sky-soft text-brand-blue-ink">
            <MailCheck className="size-7" aria-hidden="true" />
          </div>
          <h1 className="mt-5 text-3xl font-extrabold tracking-[-0.035em] text-brand-navy">
            Check your inbox
          </h1>
          <p className="mt-3 text-[0.95rem] leading-relaxed text-brand-muted">
            We sent a confirmation link to your email address. Open it to
            activate your student account, then sign in to book a consultation.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-brand-muted">
            Can&apos;t find the email? Check your spam folder or try creating
            the account again.
          </p>
          <Button asChild size="lg" className="mt-7 h-12 w-full text-base">
            <Link href="/login">Go to sign in</Link>
          </Button>
          <p className="mt-4 text-center text-sm text-brand-muted">
            Wrong email address?{" "}
            <Link
              href="/signup"
              className="font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 transition-colors hover:decoration-brand-blue-ink"
            >
              Create the account again
            </Link>
          </p>
        </div>
      ) : (
        <SignupForm />
      )}
    </AuthShell>
  );
}
