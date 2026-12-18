import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  CalendarCheck2,
  CalendarClock,
  CalendarPlus,
  Check,
  ListChecks,
  LockKeyhole,
  ShieldCheck,
  SquareCheckBig,
} from "lucide-react";

import { BrandLogo, BrandMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { getSessionUser } from "@/lib/auth/session";

const HERO_POINTS = [
  "Four booking fields",
  "One student dashboard",
  "Read-only admin register",
];

const FEATURE_CARDS = [
  {
    id: "book-a-consultation",
    step: "01",
    icon: CalendarPlus,
    iconTile: "bg-brand-sky-soft text-brand-blue-ink",
    title: "Book a consultation",
    body: "Enter a first name, last name, the reason and a date and time. The booking form creates the consultation straight away.",
    footer: (
      <div className="flex flex-wrap gap-1.5">
        {["First name", "Last name", "Reason", "Date & time"].map((field) => (
          <span
            key={field}
            className="rounded-full bg-brand-cream px-2.5 py-1 text-[0.7rem] font-semibold text-brand-muted ring-1 ring-brand-line"
          >
            {field}
          </span>
        ))}
      </div>
    ),
  },
  {
    id: "manage-bookings",
    step: "02",
    icon: ListChecks,
    iconTile: "bg-brand-lime text-brand-navy",
    title: "Manage your schedule",
    body: "Every booking lands on your dashboard. Mark it complete or incomplete, move it to a new time or cancel it while it is active.",
    footer: (
      <div className="flex flex-wrap gap-1.5">
        <span className="rounded-full bg-brand-sky-soft px-2.5 py-1 text-[0.7rem] font-bold text-brand-navy ring-1 ring-brand-blue/15">
          Scheduled
        </span>
        <span className="rounded-full bg-brand-lime/75 px-2.5 py-1 text-[0.7rem] font-bold text-brand-navy ring-1 ring-brand-navy/10">
          Completed
        </span>
        <span className="rounded-full bg-brand-sand px-2.5 py-1 text-[0.7rem] font-bold text-[#7a4a43] ring-1 ring-[#d8bdb6]/60">
          Cancelled
        </span>
        <span className="rounded-full bg-brand-cream px-2.5 py-1 text-[0.7rem] font-semibold text-brand-muted ring-1 ring-brand-line">
          Incomplete
        </span>
      </div>
    ),
  },
  {
    id: "admin-view",
    step: "03",
    icon: ShieldCheck,
    iconTile: "bg-brand-sand text-brand-navy",
    title: "Review every booking",
    body: "Admins see one register of all consultations across the system. It is read-only, with roles enforced by the database rather than hidden buttons.",
    footer: (
      <div className="flex flex-wrap gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-cream px-2.5 py-1 text-[0.7rem] font-bold text-brand-navy ring-1 ring-brand-line">
          <LockKeyhole className="size-3" aria-hidden="true" />
          Admin role
        </span>
        <span className="rounded-full bg-brand-cream px-2.5 py-1 text-[0.7rem] font-semibold text-brand-muted ring-1 ring-brand-line">
          All students
        </span>
        <span className="rounded-full bg-brand-cream px-2.5 py-1 text-[0.7rem] font-semibold text-brand-muted ring-1 ring-brand-line">
          No edits
        </span>
      </div>
    ),
  },
];

export default async function HomePage() {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");

  return (
    <div id="top" className="flex min-h-svh flex-col bg-background">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-brand-lime focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-brand-navy focus:ring-2 focus:ring-brand-navy"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 border-b border-brand-line/70 bg-background">
        <div className="relative mx-auto flex h-[76px] w-full max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <BrandLogo />

          <nav
            aria-label="Landing page"
            className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-full border border-brand-line/70 bg-white/80 px-2 py-1.5 shadow-[0_14px_30px_-26px_rgba(12,49,102,0.45)] lg:flex"
          >
            {[
              { href: "#how-it-works", label: "How it works" },
              { href: "#manage-bookings", label: "Manage bookings" },
              { href: "#admin-view", label: "Admin view" },
            ].map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-full px-4 py-2 text-sm font-semibold text-brand-muted transition-colors hover:bg-brand-cream hover:text-brand-navy focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/login"
              className="hidden items-center gap-1.5 rounded-full px-3 py-2 text-sm font-bold text-brand-navy transition-colors hover:bg-brand-navy/5 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none sm:inline-flex"
            >
              Sign in
            </Link>
            <Button asChild size="sm" className="h-10 px-3 text-[0.8rem] sm:px-4 sm:text-sm">
              <Link href="/signup">
                Create account
                <ArrowRight className="hidden size-4 sm:block" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* First screen: plain claim, four-field fact, and the product itself. */}
        <section
          aria-labelledby="hero-heading"
          className="relative overflow-hidden border-b border-brand-line/60"
        >
          <div
            aria-hidden="true"
            className="hero-grid-lines pointer-events-none absolute inset-0 -z-10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-32 right-[-8rem] -z-10 size-[30rem] rounded-full bg-brand-sky/40 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[-10rem] left-[-8rem] -z-10 size-[26rem] rounded-full bg-brand-lime/25 blur-3xl"
          />

          <div className="mx-auto flex w-full max-w-7xl flex-col justify-center px-5 pt-10 pb-20 sm:px-8 sm:pt-14 lg:min-h-[calc(100svh-77px)] lg:py-16 xl:py-20">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[1.04fr_0.96fr] lg:gap-10 xl:gap-16">
              <div className="min-w-0 max-w-[40rem]">
                <p className="enter-rise inline-flex items-center gap-2 rounded-full border border-brand-line bg-white px-3.5 py-1.5 text-xs font-bold text-brand-navy shadow-[0_12px_28px_-24px_rgba(12,49,102,0.5)]">
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-full bg-brand-lime ring-2 ring-brand-navy/10"
                  />
                  Contour Learning Hub
                </p>

                <h1
                  id="hero-heading"
                  className="enter-rise enter-delay-1 mt-6 text-[2.65rem] leading-[0.99] font-extrabold tracking-[-0.05em] text-brand-navy text-balance sm:text-[3.65rem] lg:text-[4.15rem] xl:text-[4.65rem]"
                >
                  Consultation booking for Contour{" "}
                  <span className="highlight-block whitespace-nowrap">
                    students.
                  </span>
                </h1>

                <p className="enter-rise enter-delay-2 mt-6 max-w-[35rem] text-[1.02rem] leading-relaxed text-brand-muted sm:text-[1.1rem]">
                  Book a consultation in four fields, then mark it complete,
                  reschedule it or cancel it from your student dashboard.
                  Admins see every booking in a read-only view.
                </p>

                <div className="enter-rise enter-delay-3 mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Button
                    asChild
                    size="lg"
                    className="h-12 w-full px-6 text-base sm:w-auto"
                  >
                    <Link href="/signup">
                      Create account
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="lg"
                    className="h-12 w-full border-brand-navy/20 bg-white/70 px-6 text-base sm:w-auto"
                  >
                    <Link href="/login">Sign in</Link>
                  </Button>
                </div>

                <ul className="enter-rise enter-delay-3 mt-8 flex flex-wrap gap-x-5 gap-y-2.5">
                  {HERO_POINTS.map((point) => (
                    <li
                      key={point}
                      className="flex items-center gap-2 text-sm font-semibold text-brand-navy/85"
                    >
                      <span className="flex size-5 items-center justify-center rounded-full bg-brand-lime text-brand-navy">
                        <Check
                          className="size-3"
                          strokeWidth={3}
                          aria-hidden="true"
                        />
                      </span>
                      {point}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Live HTML preview of the app (the product is the hero visual). */}
              <div className="enter-rise enter-delay-2 relative mx-auto min-w-0 w-full max-w-[35rem] px-2 sm:px-6 lg:mx-0 lg:max-w-none lg:px-2">
                <div
                  aria-hidden="true"
                  className="absolute top-[-1.4rem] right-1 h-40 w-40 rounded-[2.6rem] bg-brand-sky sm:right-8 sm:h-48 sm:w-48"
                />
                <div
                  aria-hidden="true"
                  className="absolute bottom-[-1.2rem] left-0 h-36 w-36 rounded-full bg-brand-lime sm:left-10 sm:h-44 sm:w-44"
                />

                <span className="absolute -top-3 right-5 z-20 hidden items-center gap-2 rounded-full bg-brand-navy px-3.5 py-2 text-xs font-bold text-brand-cream shadow-[0_16px_30px_-18px_rgba(12,49,102,0.8)] sm:inline-flex">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-brand-lime"
                  />
                  Consultation management
                </span>

                <div
                  role="img"
                  aria-label="Preview of the Contour Learning Hub dashboard: a scheduled maths consultation with buttons to mark it complete, reschedule it or cancel it, plus a completed chemistry consultation below."
                  className="relative z-10 rounded-[2rem] border border-brand-navy/10 bg-white p-4 pb-8 shadow-[0_38px_80px_-46px_rgba(12,49,102,0.55)] sm:p-5 sm:pb-11"
                >
                  <div className="flex items-center justify-between gap-3 rounded-[1.35rem] bg-brand-cream/80 px-3.5 py-3">
                    <div className="flex items-center gap-2.5">
                      <BrandMark className="size-8" />
                      <div>
                        <p className="text-sm leading-none font-extrabold tracking-[-0.02em] text-brand-navy">
                          Your consultations
                        </p>
                        <p className="mt-1 text-[0.65rem] leading-none font-semibold text-brand-muted">
                          Student dashboard
                        </p>
                      </div>
                    </div>
                    <span className="flex size-8 items-center justify-center rounded-full bg-brand-navy text-[0.65rem] font-extrabold text-brand-lime">
                      MC
                    </span>
                  </div>

                  <div className="mt-3.5 flex gap-2">
                    <span className="flex-1 rounded-2xl bg-brand-navy px-3 py-2.5">
                      <span className="block text-lg leading-none font-extrabold tracking-[-0.04em] text-white">
                        2
                      </span>
                      <span className="mt-1 block text-[0.62rem] font-semibold text-brand-cream/65">
                        Scheduled
                      </span>
                    </span>
                    <span className="flex-1 rounded-2xl bg-brand-sand px-3 py-2.5">
                      <span className="block text-lg leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                        1
                      </span>
                      <span className="mt-1 block text-[0.62rem] font-semibold text-brand-muted">
                        Completed
                      </span>
                    </span>
                    <span className="flex-1 rounded-2xl bg-brand-lime/60 px-3 py-2.5">
                      <span className="block text-lg leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                        1
                      </span>
                      <span className="mt-1 block text-[0.62rem] font-semibold text-brand-navy/70">
                        New booking
                      </span>
                    </span>
                  </div>

                  <div className="mt-3.5 rounded-[1.45rem] border border-brand-blue/15 bg-brand-sky-soft/70 p-3.5 sm:p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span className="flex size-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-white text-brand-navy sm:size-14">
                          <span className="text-xl leading-none font-extrabold tracking-[-0.04em] sm:text-2xl">
                            24
                          </span>
                          <span className="mt-0.5 text-[0.58rem] leading-none font-bold tracking-[0.12em] uppercase">
                            Dec
                          </span>
                        </span>
                        <div>
                          <p className="text-sm leading-snug font-extrabold tracking-[-0.02em] text-brand-navy">
                            Consultation for Mia Chen
                          </p>
                          <p className="mt-1 text-[0.78rem] leading-snug text-brand-muted">
                            Maths Methods 1/2 — calculus and SAC preparation.
                          </p>
                        </div>
                      </div>
                      <span className="hidden shrink-0 items-center gap-1 rounded-full bg-white px-2 py-1 text-[0.62rem] leading-none font-bold text-brand-navy ring-1 ring-brand-blue/15 sm:inline-flex">
                        <CalendarClock
                          className="size-3"
                          aria-hidden="true"
                        />
                        Scheduled
                      </span>
                    </div>

                    <p className="mt-3 flex items-center gap-1.5 text-[0.75rem] font-bold text-brand-navy/85">
                      <CalendarClock
                        className="size-3.5 text-brand-blue-ink"
                        aria-hidden="true"
                      />
                      Thu, 24 Dec 2026 · 4:30 pm
                    </p>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1.5 text-[0.68rem] font-bold text-brand-navy ring-1 ring-brand-navy/10">
                        <SquareCheckBig
                          className="size-3.5"
                          aria-hidden="true"
                        />
                        Mark complete
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1.5 text-[0.68rem] font-bold text-brand-navy ring-1 ring-brand-navy/10">
                        <CalendarClock
                          className="size-3.5"
                          aria-hidden="true"
                        />
                        Reschedule
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-3 rounded-[1.35rem] border border-brand-line/80 bg-white p-3.5">
                    <span className="flex size-11 shrink-0 flex-col items-center justify-center rounded-2xl bg-brand-lime/75 text-brand-navy">
                      <span className="text-base leading-none font-extrabold tracking-[-0.04em]">
                        18
                      </span>
                      <span className="mt-0.5 text-[0.54rem] leading-none font-bold tracking-[0.1em] uppercase">
                        Dec
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="text-[0.8rem] leading-tight font-extrabold tracking-[-0.01em] text-brand-navy">
                          Consultation for Mia Chen
                        </p>
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-lime/70 px-2 py-0.5 text-[0.6rem] leading-none font-bold text-brand-navy">
                          <CalendarCheck2
                            className="size-2.5"
                            aria-hidden="true"
                          />
                          Completed
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[0.72rem] text-brand-muted">
                        English Language — reviewing argument analysis.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="absolute -bottom-6 -left-1 z-20 hidden w-[15.5rem] items-center gap-3 rounded-[1.4rem] border border-brand-line bg-white p-3.5 shadow-[0_26px_55px_-30px_rgba(12,49,102,0.5)] sm:flex lg:-left-7">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-navy text-brand-lime">
                    <ShieldCheck className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs leading-tight font-extrabold text-brand-navy">
                      Admin register included
                    </p>
                    <p className="mt-1 text-[0.68rem] leading-snug font-medium text-brand-muted">
                      Every booking, read-only.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works: three concrete product behaviours, one per card. */}
        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="scroll-mt-24 py-20 sm:py-24 lg:py-28"
        >
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <p className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-brand-blue-ink ring-1 ring-brand-line">
                  How it works
                </p>
                <h2
                  id="how-heading"
                  className="mt-4 text-[2rem] leading-[1.04] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]"
                >
                  Three steps from booking to{" "}
                  <span className="highlight-block">done.</span>
                </h2>
              </div>
              <p className="max-w-sm text-[0.95rem] leading-relaxed text-brand-muted lg:pb-1.5">
                Built for students to manage their own consultations, and for
                the Contour team to see every booking without editing it.
              </p>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-3">
              {FEATURE_CARDS.map((card, index) => {
                const Icon = card.icon;
                return (
                  <article
                    key={card.id}
                    id={card.id}
                    className="group flex scroll-mt-28 flex-col rounded-[2rem] border border-brand-line/85 bg-white p-6 shadow-[0_22px_55px_-46px_rgba(12,49,102,0.35)] transition-all duration-300 hover:-translate-y-0.5 hover:border-brand-navy/15 hover:shadow-[0_28px_60px_-42px_rgba(12,49,102,0.42)] sm:p-7"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`flex size-12 items-center justify-center rounded-2xl ${card.iconTile}`}
                      >
                        <Icon
                          className="size-5.5"
                          strokeWidth={2.2}
                          aria-hidden="true"
                        />
                      </span>
                      <span className="text-xs font-extrabold tracking-[0.12em] text-brand-muted/60">
                        {card.step}
                      </span>
                    </div>

                    <h3 className="mt-6 text-[1.35rem] leading-tight font-extrabold tracking-[-0.03em] text-brand-navy">
                      {card.title}
                    </h3>
                    <p className="mt-3 flex-1 text-[0.95rem] leading-relaxed text-brand-muted">
                      {card.body}
                    </p>

                    <div className="mt-6 border-t border-brand-line/75 pt-5">
                      {card.footer}
                    </div>

                    <span
                      aria-hidden="true"
                      className={`mt-6 h-1 w-10 rounded-full transition-all duration-300 group-hover:w-16 ${
                        index === 1 ? "bg-brand-lime" : index === 2 ? "bg-brand-sky" : "bg-brand-blue"
                      }`}
                    />
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Closing call to action on the brand navy band. */}
        <section aria-labelledby="closing-heading" className="pb-6 sm:pb-10">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
            <div className="relative overflow-hidden rounded-[2.5rem] bg-brand-navy px-6 py-10 text-brand-cream sm:px-10 sm:py-14 lg:grid lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-12 lg:px-14 lg:py-16">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -right-20 size-72 rounded-full bg-brand-blue/35 blur-2xl"
              />
              <svg
                aria-hidden="true"
                viewBox="0 0 420 300"
                className="pointer-events-none absolute -right-10 bottom-[-3rem] hidden w-[28rem] opacity-80 lg:block"
                fill="none"
              >
                <path
                  d="M20 250C120 160 240 120 400 110"
                  stroke="#dcff3f"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
                <path
                  d="M50 290C150 200 270 160 430 150"
                  stroke="#fff9f1"
                  strokeOpacity="0.35"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
                <path
                  d="M-10 212C100 120 230 80 380 72"
                  stroke="#4d65ff"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
              </svg>

              <div className="relative z-10">
                <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-brand-lime">
                  Ready when you are
                </p>
                <h2
                  id="closing-heading"
                  className="mt-5 max-w-[16ch] text-[2.1rem] leading-[1.02] font-extrabold tracking-[-0.04em] text-balance sm:text-[2.8rem] lg:text-[3.2rem]"
                >
                  Book your next consultation in four fields.
                </h2>
                <p className="mt-5 max-w-[42ch] text-[0.98rem] leading-relaxed text-brand-cream/80">
                  Create a student account to book and manage consultations.
                  Admin accounts are assigned by the Contour team and open a
                  read-only register of every booking.
                </p>
                <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Button
                    asChild
                    size="lg"
                    className="h-12 w-full px-6 text-base sm:w-auto"
                  >
                    <Link href="/signup">
                      Create account
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="lg"
                    className="h-12 w-full border-white/25 bg-transparent px-6 text-base text-brand-cream hover:border-white/40 hover:bg-white/10 sm:w-auto"
                  >
                    <Link href="/login">Sign in</Link>
                  </Button>
                </div>
                <p className="mt-4 text-xs font-medium text-brand-cream/60">
                  Already an admin? Sign in with your Contour admin account.
                </p>
              </div>

              <div className="relative z-10 mt-10 lg:mt-0 lg:justify-self-end">
                <div className="w-full max-w-[22rem] rounded-[1.8rem] border border-white/12 bg-white/[0.07] p-5 backdrop-blur-sm lg:rotate-0">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-brand-lime">
                      <ShieldCheck className="size-4" aria-hidden="true" />
                      Admin preview
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-cream/10 px-2.5 py-1 text-[0.65rem] font-bold text-brand-cream">
                      <LockKeyhole className="size-3" aria-hidden="true" />
                      Read-only
                    </span>
                  </div>
                  <div className="mt-4 space-y-2.5">
                    {[
                      { name: "Mia Chen", reason: "Maths Methods 1/2", status: "Scheduled", dot: "bg-brand-sky" },
                      { name: "Leo Williams", reason: "UCAT decision-making", status: "Scheduled", dot: "bg-brand-sky" },
                      { name: "Mia Chen", reason: "English Language", status: "Completed", dot: "bg-brand-lime" },
                    ].map((row) => (
                      <div
                        key={`${row.name}-${row.reason}`}
                        className="flex items-center gap-3 rounded-2xl bg-brand-cream/[0.07] px-3.5 py-3"
                      >
                        <span
                          aria-hidden="true"
                          className={`size-2 shrink-0 rounded-full ${row.dot}`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-brand-cream">
                            {row.name}
                          </p>
                          <p className="mt-0.5 truncate text-[0.68rem] text-brand-cream/60">
                            {row.reason}
                          </p>
                        </div>
                        <span className="shrink-0 text-[0.65rem] font-semibold text-brand-cream/75">
                          {row.status}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-4 text-[0.7rem] leading-relaxed text-brand-cream/55">
                    A read-only register of every consultation across the
                    system.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-brand-line/70 bg-background">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-8 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div>
            <BrandLogo />
            <p className="mt-3 max-w-md text-sm leading-relaxed text-brand-muted">
              Consultation booking and management for Contour students and
              admins. A mini-LMS assessment project built with Next.js,
              Supabase and shadcn/ui.
            </p>
          </div>
          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-brand-navy"
          >
            <a
              href="#how-it-works"
              className="rounded-md underline-offset-4 transition-colors hover:text-brand-blue-ink hover:underline focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              How it works
            </a>
            <Link
              href="/login"
              className="rounded-md underline-offset-4 transition-colors hover:text-brand-blue-ink hover:underline focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-md underline-offset-4 transition-colors hover:text-brand-blue-ink hover:underline focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              Create account
            </Link>
          </nav>
        </div>
        <div className="border-t border-brand-line/60">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-1.5 px-5 py-4 text-xs font-medium text-brand-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <span>© 2026 Contour Learning Hub · Mini-LMS assessment</span>
            <span>Not the production Contour Learning Portal.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
