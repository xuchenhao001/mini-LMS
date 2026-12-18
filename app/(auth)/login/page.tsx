import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { getSessionUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to book and manage your Contour consultations.",
};

type LoginPageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");

  const params = await searchParams;
  const initialError =
    params.error === "confirmation"
      ? "That confirmation link is invalid or has expired. Try signing in, or create a new account."
      : undefined;

  return (
    <AuthShell>
      <LoginForm initialError={initialError} />
    </AuthShell>
  );
}
