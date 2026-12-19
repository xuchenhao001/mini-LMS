import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CircleCheck,
  CircleSlash,
  ListChecks,
} from "lucide-react";

import { ConsultationCard } from "@/components/consultations/consultation-card";
import { PaginationNav } from "@/components/consultations/pagination-nav";
import { PendingFeedbackPrompt } from "@/components/feedback/pending-feedback-prompt";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import {
  DEFAULT_PAGE_SIZE,
  pageToOffset,
  parsePageParam,
  totalPages,
} from "@/lib/consultations/pagination";
import type { Consultation } from "@/lib/consultations/types";
import { getMyFeedbackState } from "@/lib/feedback/server";
import { getBookableTutors } from "@/lib/operations/server";
import { getSchedulingPolicy } from "@/lib/scheduling/server";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "View and manage your Contour consultations.",
};

type DashboardPageProps = {
  searchParams: Promise<{ page?: string | string[] }>;
};

export default async function DashboardPage({
  searchParams,
}: DashboardPageProps) {
  const { supabase } = await requirePermission(PERMISSIONS.consultationReadOwn);
  const params = await searchParams;
  const page = parsePageParam(params.page);
  const offset = pageToOffset(page);

  // The RPC filters to student_id = auth.uid() (even if the caller is an admin)
  // and applies the dashboard ordering in SQL, so paging never splits a
  // client-side sort. Counts come from an own-rows-only SQL aggregate
  // (student_consultation_status_counts) rather than the page rows, so summary
  // figures stay accurate beyond the page size — and admins visiting their own
  // dashboard do not see system-wide totals next to their personal list.
  const [listResult, countsResult, policy, tutors, feedbackState] = await Promise.all([
    supabase.rpc("list_student_consultations", {
      p_limit: DEFAULT_PAGE_SIZE,
      p_offset: offset,
    }),
    supabase.rpc("student_consultation_status_counts").single(),
    getSchedulingPolicy(supabase, "dashboard"),
    getBookableTutors(supabase),
    getMyFeedbackState(supabase),
  ]);
  const tutorById = new Map(tutors.map((tutor) => [tutor.id, tutor]));
  const pendingFeedbackIds = new Set(
    feedbackState.pending.map((item) => item.consultation_id),
  );
  const feedbackByConsultation = new Map(
    feedbackState.feedback.map((item) => [item.consultation_id, item]),
  );

  if (listResult.error || countsResult.error) {
    console.error(
      "Dashboard consultations query failed:",
      listResult.error?.message ?? countsResult.error?.message,
    );
    throw new Error("Could not load your consultations.");
  }

  const consultations: Consultation[] = listResult.data ?? [];
  const counts = countsResult.data;
  const total = counts.total;
  const pages = totalPages(total, DEFAULT_PAGE_SIZE);
  const isOutOfRange = total > 0 && page > pages;
  const lastPageHref = pages > 1 ? `/dashboard?page=${pages}` : "/dashboard";

  const summary = [
    {
      label: "Scheduled",
      value: counts.scheduled,
      icon: CalendarClock,
      tile: "bg-brand-sky-soft text-brand-blue-ink",
      note: "Still to come or waiting to be marked complete.",
    },
    {
      label: "Completed",
      value: counts.completed,
      icon: CircleCheck,
      tile: "bg-brand-lime text-brand-navy",
      note: "Marked as done by your tutor.",
    },
    {
      label: "No show",
      value: counts.no_show,
      icon: CircleSlash,
      tile: "bg-brand-sand text-status-cancelled",
      note: "Recorded by your tutor if the session did not go ahead.",
    },
    {
      label: "Total bookings",
      value: total,
      icon: ListChecks,
      tile: "bg-brand-sand text-brand-navy",
      note: "Includes cancelled and closed consultations kept for history.",
    },
  ];

  return (
    <div className="space-y-8">
      <header className="enter-rise flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
            Student dashboard
          </p>
          <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
            Your consultations
          </h1>
          <p className="mt-2.5 max-w-xl text-[0.98rem] leading-relaxed text-brand-muted">
            Book a new time, give feedback after a completed consultation, or
            reschedule and cancel your bookings. Changes show up here straight
            away.
          </p>
        </div>

        <Button asChild size="lg" className="h-12 shrink-0 px-5 text-base">
          <Link href="/consultations/new">
            <CalendarPlus className="size-4" aria-hidden="true" />
            Book consultation
          </Link>
        </Button>
      </header>

      <PendingFeedbackPrompt pending={feedbackState.pending} />

      <section aria-label="Consultation summary" className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {summary.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-[1.6rem] border border-brand-line/80 bg-white p-4.5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)] sm:p-5"
            >
              <div className="flex items-center gap-4">
                <span
                  className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${item.tile}`}
                >
                  <Icon className="size-5.5" strokeWidth={2.2} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[1.85rem] leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                    {item.value}
                  </p>
                  <p className="mt-1.5 text-sm font-semibold text-brand-muted">
                    {item.label}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-brand-muted">
                {item.note}
              </p>
            </div>
          );
        })}
      </section>

      <section aria-labelledby="consultations-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="consultations-heading"
              className="text-xl font-extrabold tracking-[-0.025em] text-brand-navy sm:text-2xl"
            >
              All consultations
            </h2>
            <p className="mt-1 text-sm text-brand-muted">
              Scheduled bookings come first, soonest at the top.
            </p>
          </div>
          {total > 0 ? (
            <span className="rounded-full bg-brand-sand px-3 py-1 text-xs font-bold text-brand-navy">
              {total} {total === 1 ? "booking" : "bookings"}
            </span>
          ) : null}
        </div>

        {total === 0 ? (
          <div className="rounded-[1.9rem] border border-dashed border-brand-navy/20 bg-white/70 px-6 py-12 text-center sm:py-16">
            <span className="mx-auto flex size-16 items-center justify-center rounded-[1.35rem] bg-brand-sky-soft text-brand-blue-ink">
              <CalendarDays className="size-8" aria-hidden="true" />
            </span>
            <h3 className="mt-5 text-xl font-extrabold tracking-[-0.02em] text-brand-navy">
              No consultations booked yet
            </h3>
            <p className="mx-auto mt-2 max-w-lg text-[0.95rem] leading-relaxed text-brand-muted text-pretty">
              Choose a tutor and an available time from their schedule. Your
              booking appears here so you can reschedule or cancel it, and your
              tutor records the outcome after the session.
            </p>
            <Button
              asChild
              size="lg"
              className="mt-6 h-auto min-h-12 w-full max-w-full justify-center px-5 py-3 text-center text-sm leading-snug whitespace-normal sm:w-auto sm:px-6 sm:text-base"
            >
              <Link href="/consultations/new">
                Book your first consultation
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        ) : isOutOfRange ? (
          <div className="rounded-[1.9rem] border border-dashed border-brand-navy/20 bg-white/70 px-6 py-12 text-center">
            <h3 className="text-xl font-extrabold tracking-[-0.02em] text-brand-navy">
              No consultations on this page
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-brand-muted">
              You have {total} {total === 1 ? "booking" : "bookings"} across{" "}
              {pages} {pages === 1 ? "page" : "pages"}.
            </p>
            <Button asChild variant="outline" size="lg" className="mt-6 h-11 border-brand-navy/15 bg-white">
              <Link href={lastPageHref}>
                {pages > 1 ? `Go to page ${pages}` : "Back to your dashboard"}
              </Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="space-y-4">
              {consultations.map((consultation) => (
                <ConsultationCard
                  key={consultation.id}
                  consultation={consultation}
                  policy={policy}
                  tutor={
                    consultation.assigned_tutor_id
                      ? tutorById.get(consultation.assigned_tutor_id)
                      : undefined
                  }
                  feedback={feedbackByConsultation.get(consultation.id)}
                  feedbackInviteOpen={pendingFeedbackIds.has(consultation.id)}
                />
              ))}
            </div>
            <PaginationNav
              page={page}
              totalPages={pages}
              total={total}
              pageSize={DEFAULT_PAGE_SIZE}
              basePath="/dashboard"
              itemLabel="booking"
            />
          </>
        )}
      </section>
    </div>
  );
}
