import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CalendarCheck2, CalendarClock, ListChecks } from "lucide-react";

import { BookingForm } from "@/components/consultations/booking-form";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getBookableTutors } from "@/lib/operations/server";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { formatTimeLabel, formatWeekdayList } from "@/lib/scheduling/slots";

export const metadata: Metadata = {
  title: "Book a consultation",
  description: "Book a new Contour consultation with an available tutor.",
};

const NEXT_STEPS = [
  {
    icon: CalendarCheck2,
    title: "Pick your tutor and time",
    body: "Only times inside your chosen tutor's availability are offered, so your booking is confirmed with them straight away.",
  },
  {
    icon: ListChecks,
    title: "Your tutor records the outcome",
    body: "After the session your tutor marks it complete or records a no-show from their schedule.",
  },
  {
    icon: CalendarClock,
    title: "Reschedule or cancel while it is scheduled",
    body: "You can move or cancel an active booking from your dashboard. Cancelled consultations stay in your history.",
  },
];

export default async function NewConsultationPage() {
  const { supabase, user } = await requirePermission(PERMISSIONS.consultationBookOwn);
  const [policy, tutors] = await Promise.all([
    getSchedulingPolicy(supabase, "consultations/new"),
    getBookableTutors(supabase),
  ]);

  const { data: previous } = await supabase
    .from("consultations")
    .select("first_name, last_name")
    .eq("student_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (
    <div className="space-y-7">
      <div className="enter-rise">
        <Link
          href="/dashboard"
          className="flex w-fit items-center gap-1.5 rounded-full text-sm font-semibold text-brand-muted transition-colors hover:text-brand-navy focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to dashboard
        </Link>

        <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
          New booking
        </p>
        <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
          Book a consultation
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
          Tell us who the consultation is for, choose a tutor, and pick a time
          from their availability. You can reschedule or cancel later from your
          dashboard.
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <section
          aria-labelledby="booking-form-heading"
          className="enter-rise enter-delay-1 rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-7"
        >
          <div className="mb-6 border-b border-brand-line/70 pb-5">
            <h2
              id="booking-form-heading"
              className="text-xl font-extrabold tracking-[-0.025em] text-brand-navy"
            >
              Consultation details
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-brand-muted">
              All fields are required. Your booking is visible to you, your
              assigned tutor and Contour administrators.
            </p>
          </div>
          <BookingForm
            defaultFirstName={previous?.first_name ?? ""}
            defaultLastName={previous?.last_name ?? ""}
            policy={policy}
            tutors={tutors}
          />
        </section>

        <aside className="enter-rise enter-delay-2 overflow-hidden rounded-[1.9rem] bg-brand-navy p-6 text-brand-cream shadow-[0_28px_70px_-42px_rgba(12,49,102,0.8)]">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-brand-lime">
            What happens next
          </p>
          <h2 className="mt-4 text-[1.55rem] leading-[1.12] font-extrabold tracking-[-0.03em]">
            From booking to done, in one place.
          </h2>

          <ol className="mt-6 space-y-5">
            {NEXT_STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <li key={step.title} className="flex gap-3.5">
                  <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-brand-lime">
                    <Icon className="size-4.5" aria-hidden="true" />
                    <span className="absolute -top-1.5 -left-1.5 flex size-4.5 items-center justify-center rounded-full bg-brand-lime text-xs leading-none font-extrabold text-brand-navy">
                      {index + 1}
                    </span>
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-brand-cream">
                      {step.title}
                    </h3>
                    <p className="mt-1 text-[0.82rem] leading-relaxed text-brand-cream/70">
                      {step.body}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 text-xs leading-relaxed text-brand-cream/75">
            Times are shown in {policy.timeZone} ({formatWeekdayList(policy.openWeekdays)}, {formatTimeLabel(policy.openTime)}–{formatTimeLabel(policy.closeTime)}). Bookings must start in the future, at least {policy.minNoticeMinutes} minutes ahead and within {policy.maxHorizonDays} days.
          </div>
        </aside>
      </div>
    </div>
  );
}
