import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";

import { BrandLogo, ContourLogo } from "@/components/brand/logo";

const PANEL_POINTS = [
  "Book a consultation in four fields.",
  "Mark it complete, reschedule it or cancel it.",
  "Keep every booking in one student dashboard.",
];

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col overflow-hidden bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-brand-lime focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-brand-navy focus:ring-2 focus:ring-brand-navy"
      >
        Skip to main content
      </a>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -right-24 -z-10 size-[26rem] rounded-full bg-brand-sky/45 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -left-24 -z-10 size-[22rem] rounded-full bg-brand-lime/25 blur-3xl"
      />

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8 lg:py-7">
        <BrandLogo />
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-brand-muted transition-colors hover:bg-brand-navy/5 hover:text-brand-navy focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to home
        </Link>
      </header>

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-6xl flex-1 items-center px-5 pt-2 pb-10 sm:px-8 lg:py-10"
      >
        <div className="grid w-full items-stretch gap-8 lg:grid-cols-[1.02fr_0.98fr] lg:gap-10">
          <section className="enter-rise relative hidden overflow-hidden rounded-[2.25rem] bg-brand-navy p-10 text-brand-cream lg:flex lg:flex-col lg:justify-between xl:p-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-brand-blue/35 blur-2xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-36 -left-20 size-80 rounded-full bg-brand-blue/25 blur-2xl"
            />

            <div className="relative z-10">
              <ContourLogo tone="cream" className="h-auto w-40" />
              <p className="mt-7 max-w-[11ch] text-[2.65rem] leading-[1.02] font-extrabold tracking-[-0.045em] text-balance xl:text-[3.15rem]">
                Your consultations,{" "}
                <span className="highlight-block mt-1">in one place.</span>
              </p>
              <p className="mt-5 max-w-[34ch] text-base leading-relaxed text-brand-cream/80">
                One simple space for Contour students to book and manage
                consultations.
              </p>
            </div>

            <div className="relative z-10 mt-10">
              <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur-sm">
                <p className="text-xs font-bold tracking-[0.12em] text-brand-lime uppercase">
                  What you can do
                </p>
                <ul className="mt-3.5 space-y-3">
                  {PANEL_POINTS.map((point) => (
                    <li
                      key={point}
                      className="flex items-start gap-3 text-sm leading-snug text-brand-cream/90"
                    >
                      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-lime text-brand-navy">
                        <Check className="size-3.5" strokeWidth={2.6} aria-hidden="true" />
                      </span>
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
              <p className="mt-5 text-xs font-medium text-brand-cream/55">
                A mini-LMS built with Next.js and Supabase.
              </p>
            </div>
          </section>

          <section className="enter-rise enter-delay-1 flex items-center justify-center">
            <div className="w-full">{children}</div>
          </section>
        </div>
      </main>
    </div>
  );
}
