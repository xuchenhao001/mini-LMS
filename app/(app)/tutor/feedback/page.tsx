import type { Metadata } from "next";
import Link from "next/link";
import {
  BarChart3,
  Lock,
  MessageSquareText,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";

import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getMyTutorFeedbackSummary } from "@/lib/feedback/server";
import {
  FEEDBACK_MIN_RESPONSES,
  FEEDBACK_OUTCOME_LABELS,
  FEEDBACK_PERIOD_OPTIONS,
  feedbackPeriodLabel,
  feedbackReasonLabel,
  formatFeedbackPercent,
  parseFeedbackDays,
  type FeedbackOutcome,
} from "@/lib/feedback/taxonomy";
import type { FeedbackReasonCount } from "@/lib/feedback/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Student feedback",
  description: "Grouped answers from students you have seen.",
};

type TutorFeedbackPageProps = {
  searchParams: Promise<{ days?: string | string[] }>;
};

const OUTCOME_ORDER: FeedbackOutcome[] = ["solved", "partly", "not_solved"];

const OUTCOME_BAR_STYLES: Record<FeedbackOutcome, string> = {
  solved: "bg-brand-blue",
  partly: "bg-brand-sky",
  not_solved: "bg-status-cancelled-ring",
};

function ReasonList({
  items,
  emptyCopy,
}: {
  items: FeedbackReasonCount[];
  emptyCopy: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm leading-relaxed text-brand-muted">{emptyCopy}</p>;
  }

  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li
          key={item.code}
          className="flex items-center justify-between gap-3 rounded-2xl bg-brand-cream/60 px-3.5 py-2.5"
        >
          <span className="text-sm font-semibold text-brand-navy">
            {feedbackReasonLabel(item.code)}
          </span>
          <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-brand-muted ring-1 ring-brand-navy/10">
            {item.count} {item.count === 1 ? "mention" : "mentions"}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default async function TutorFeedbackPage({
  searchParams,
}: TutorFeedbackPageProps) {
  const { supabase } = await requirePermission(
    PERMISSIONS.feedbackReadTutorSummary,
  );
  const params = await searchParams;
  const days = parseFeedbackDays(params.days);
  const summary = await getMyTutorFeedbackSummary(supabase, days);
  const periodLabel = feedbackPeriodLabel(days);

  const outcomes = summary.outcomes;
  const total = outcomes
    ? outcomes.solved + outcomes.partly + outcomes.not_solved
    : 0;

  return (
    <div className="space-y-7">
      <header className="enter-rise flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
            Tutor workspace
          </p>
          <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
            Student feedback
          </h1>
          <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
            Grouped answers from students you’ve seen. Individual responses and
            comments stay private, and results only appear once at least{" "}
            {FEEDBACK_MIN_RESPONSES} students have answered.
          </p>
        </div>

        <nav
          aria-label="Feedback period"
          className="flex flex-wrap gap-1.5 rounded-full border border-brand-line/80 bg-white p-1 lg:flex-nowrap lg:shrink-0"
        >
          {FEEDBACK_PERIOD_OPTIONS.map((option) => {
            const active = option.days === days;
            return (
              <Link
                key={option.days}
                href={`/tutor/feedback?days=${option.days}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "touch-target inline-flex items-center justify-center rounded-full px-3.5 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  active
                    ? "bg-brand-navy text-white"
                    : "text-brand-muted hover:bg-brand-sand/70 hover:text-brand-navy",
                )}
              >
                {option.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {summary.suppressed ? (
        <section className="rounded-[1.9rem] border border-brand-line/85 bg-white p-6 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-8">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
            <Lock className="size-7" strokeWidth={2.1} aria-hidden="true" />
          </span>
          <h2 className="mt-5 text-xl font-extrabold tracking-[-0.025em] text-brand-navy sm:text-2xl">
            Not enough feedback yet
          </h2>
          <p className="mt-2 max-w-2xl text-[0.95rem] leading-relaxed text-brand-muted">
            Results for {periodLabel.toLowerCase()} appear after at least{" "}
            {FEEDBACK_MIN_RESPONSES} students answer from consultations in this
            period. Small groups stay hidden so no individual student can be
            identified from their answer.
          </p>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-brand-muted">
            Try a longer period if you have been tutoring for a while. In the
            meantime, your own private session notes remain the best place to
            reflect on a specific consultation.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {FEEDBACK_PERIOD_OPTIONS.filter((option) => option.days !== days).map(
              (option) => (
                <Link
                  key={option.days}
                  href={`/tutor/feedback?days=${option.days}`}
                  className="touch-target inline-flex items-center gap-1.5 rounded-full border border-brand-navy/15 px-3.5 py-2 text-xs font-bold text-brand-navy transition-colors hover:bg-brand-sand/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                >
                  <MessageSquareText className="size-3.5" aria-hidden="true" />
                  {option.label}
                </Link>
              ),
            )}
          </div>
        </section>
      ) : (
        <>
          <section
            aria-label="Feedback summary"
            className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="rounded-[1.6rem] border border-brand-line/80 bg-white p-5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sky-soft text-brand-navy">
                  <TrendingUp className="size-5" strokeWidth={2.2} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[1.85rem] leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                    {formatFeedbackPercent(
                      total > 0 && outcomes ? (outcomes.solved / total) * 100 : null,
                    )}
                  </p>
                  <p className="mt-1.5 text-sm font-semibold text-brand-muted">
                    Said Yes
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-brand-muted">
                {outcomes?.solved ?? 0} of {total} responses said the
                consultation solved their problem.
              </p>
            </div>

            <div className="rounded-[1.6rem] border border-brand-line/80 bg-white p-5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sky-soft text-brand-blue-ink">
                  <MessageSquareText className="size-5" strokeWidth={2.2} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[1.85rem] leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                    {summary.response_count ?? 0}
                  </p>
                  <p className="mt-1.5 text-sm font-semibold text-brand-muted">
                    Responses
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-brand-muted">
                From {summary.completed_count ?? 0} completed{" "}
                {(summary.completed_count ?? 0) === 1 ? "consultation" : "consultations"}{" "}
                in this period.
              </p>
            </div>

            <div className="rounded-[1.6rem] border border-brand-line/80 bg-white p-5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
                  <BarChart3 className="size-5" strokeWidth={2.2} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[1.85rem] leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                    {formatFeedbackPercent(summary.response_rate)}
                  </p>
                  <p className="mt-1.5 text-sm font-semibold text-brand-muted">
                    Response rate
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-brand-muted">
                {summary.response_count ?? 0} of {summary.completed_count ?? 0}{" "}
                students answered. Silence is never counted as solved.
              </p>
            </div>

            <div className="rounded-[1.6rem] border border-brand-line/80 bg-white p-5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-brand-sky-soft text-brand-blue-ink">
                <ShieldCheck className="size-5" strokeWidth={2.2} aria-hidden="true" />
              </span>
              <p className="mt-4 text-sm leading-relaxed text-brand-muted">
                This is a reflection tool, not a score. Problem difficulty,
                session length and student confidence all shape the answers.
              </p>
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
            <section className="rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
              <h2 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy sm:text-xl">
                How students answered
              </h2>
              <p className="mt-1 text-sm text-brand-muted">
                {periodLabel}. {outcomes?.solved ?? 0} Yes, {outcomes?.partly ?? 0}{" "}
                Partly, {outcomes?.not_solved ?? 0} Not yet.
              </p>

              <div
                className="mt-5 flex h-3 overflow-hidden rounded-full bg-brand-sand"
                aria-hidden="true"
              >
                {OUTCOME_ORDER.map((outcome) => {
                  const value = outcomes?.[outcome] ?? 0;
                  if (value === 0) return null;
                  return (
                    <span
                      key={outcome}
                      className={OUTCOME_BAR_STYLES[outcome]}
                      style={{ width: `${(value / total) * 100}%` }}
                    />
                  );
                })}
              </div>

              <ul className="mt-5 space-y-2.5">
                {OUTCOME_ORDER.map((outcome) => {
                  const value = outcomes?.[outcome] ?? 0;
                  return (
                    <li
                      key={outcome}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-brand-cream/55 px-3.5 py-2.5"
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold text-brand-navy">
                        <span
                          className={cn(
                            "size-2.5 rounded-full",
                            OUTCOME_BAR_STYLES[outcome],
                          )}
                          aria-hidden="true"
                        />
                        {FEEDBACK_OUTCOME_LABELS[outcome]}
                      </span>
                      <span className="text-sm font-bold text-brand-navy">
                        {value}
                        <span className="ml-1.5 text-xs font-semibold text-brand-muted">
                          {formatFeedbackPercent(total > 0 ? (value / total) * 100 : null)}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>

              {summary.previous ? (
                <p className="mt-5 rounded-2xl bg-brand-sky-soft/45 px-4 py-3 text-xs leading-relaxed text-brand-muted">
                  <span className="font-bold text-brand-navy">
                    Previous {summary.period_days} days:
                  </span>{" "}
                  {formatFeedbackPercent(
                    (summary.previous.outcomes.solved /
                      summary.previous.response_count) *
                      100,
                  )}{" "}
                  said Yes from {summary.previous.response_count} responses.
                </p>
              ) : (
                <p className="mt-5 text-xs leading-relaxed text-brand-muted">
                  A previous-period comparison will appear once the earlier
                  period also has at least {FEEDBACK_MIN_RESPONSES} responses.
                </p>
              )}
            </section>

            <div className="space-y-5">
              <section className="rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
                <h2 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy sm:text-xl">
                  What helped
                </h2>
                <p className="mt-1 text-sm text-brand-muted">
                  Themes mentioned at least {summary.minimum_theme_mentions} times
                  by students who said Yes.
                </p>
                <div className="mt-4">
                  <ReasonList
                    items={summary.helped}
                    emptyCopy={`No theme has been mentioned ${summary.minimum_theme_mentions} times yet. Smaller counts stay hidden to protect privacy.`}
                  />
                </div>
              </section>

              <section className="rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
                <h2 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy sm:text-xl">
                  What got in the way
                </h2>
                <p className="mt-1 text-sm text-brand-muted">
                  Themes mentioned at least {summary.minimum_theme_mentions} times
                  by students who answered Partly or Not yet.
                </p>
                <div className="mt-4">
                  <ReasonList
                    items={summary.themes}
                    emptyCopy={`No theme has been mentioned ${summary.minimum_theme_mentions} times yet. Smaller counts stay hidden to protect privacy.`}
                  />
                </div>
              </section>
            </div>
          </div>

          <p className="flex items-start gap-2.5 rounded-2xl bg-white/70 px-4 py-3 text-xs leading-relaxed text-brand-muted ring-1 ring-brand-line/70">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-brand-navy" aria-hidden="true" />
            Answers identify neither the student nor the consultation. No
            individual response, comment, date or name is shown here, and
            nothing here is used to rank tutors.
          </p>
        </>
      )}
    </div>
  );
}
