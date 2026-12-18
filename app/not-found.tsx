import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

import { BrandLogo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
        <BrandLogo />
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-xl">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-sky-soft text-brand-blue-ink">
            <Compass className="size-7" aria-hidden="true" />
          </span>
          <p className="mt-6 text-sm font-bold text-brand-blue-ink">404</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-[-0.04em] text-brand-navy sm:text-5xl">
            That page is off the map
          </h1>
          <p className="mt-4 text-[1.02rem] leading-relaxed text-brand-muted">
            The address does not match a page in the Contour Learning Hub. Head
            back to your dashboard to keep managing consultations.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" className="h-12 px-6 text-base">
              <Link href="/dashboard">
                <ArrowLeft className="size-4" aria-hidden="true" />
                Back to dashboard
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="h-12 border-brand-navy/20 px-6 text-base"
            >
              <Link href="/">Go to home</Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
