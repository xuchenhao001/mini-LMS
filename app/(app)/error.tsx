"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-start rounded-[1.9rem] border border-brand-line/85 bg-white p-7 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-9">
      <span className="flex size-13 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <AlertTriangle className="size-6" aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-brand-navy">
        Something went wrong loading this page
      </h1>
      <p className="mt-2 text-[0.95rem] leading-relaxed text-brand-muted">
        The request did not complete. Try again, and if the problem continues,
        check that your Supabase project is running and your environment
        variables are set.
      </p>
      <Button type="button" size="lg" onClick={reset} className="mt-6 h-12 px-5">
        <RotateCw className="size-4" aria-hidden="true" />
        Try again
      </Button>
    </div>
  );
}
