import Link from "next/link";
import {
  BarChart3,
  Inbox,
  Lock,
  MessageSquareText,
  Users,
} from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { feedbackHref } from "@/lib/feedback/links";
import {
  FEEDBACK_MIN_RESPONSES,
  FEEDBACK_OUTCOME_LABELS,
  FOLLOW_UP_RESOLUTION_LABELS,
  FOLLOW_UP_STATUS_LABELS,
  feedbackPeriodLabel,
  feedbackReasonLabel,
  formatFeedbackPercent,
  type FeedbackOutcome,
  type FeedbackResolutionCode,
} from "@/lib/feedback/taxonomy";
import type {
  FeedbackAnalytics,
  FeedbackReasonCount,
  TutorAnalyticsRow,
} from "@/lib/feedback/types";
import { cn } from "@/lib/utils";

const OUTCOME_ORDER: FeedbackOutcome[] = ["solved", "partly", "not_solved"];
const OUTCOME_BAR_STYLES: Record<FeedbackOutcome, string> = {
  solved: "bg-brand-blue",
  partly: "bg-brand-sky",
  not_solved: "bg-status-cancelled-ring",
};

function formatWeekStart(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function ReasonCountList({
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
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={item.code}
          className="flex items-center justify-between gap-3 rounded-2xl bg-brand-cream/55 px-3.5 py-2.5"
        >
          <span className="text-sm font-semibold text-brand-navy">
            {feedbackReasonLabel(item.code)}
          </span>
          <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-brand-muted ring-1 ring-brand-navy/10">
            {item.count}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AnalyticsOverview({
  analytics,
  days,
  tutorId,
}: {
  analytics: FeedbackAnalytics;
  days: number;
  tutorId?: string;
}) {
  const { outcomes, follow_ups: followUps } = analytics;
  const activeFollowUps = followUps.open + followUps.contacted;
  const periodLabel = feedbackPeriodLabel(days).toLowerCase();

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold tracking-[-0.025em] text-brand-navy sm:text-2xl">
          Overview
        </h2>
        <p className="mt-1 text-sm text-brand-muted">
          {periodLabel}
          {tutorId ? " · one tutor" : " · all tutors"}. Times shown in{" "}
          {analytics.time_zone}.
        </p>
      </div>

      <section
        aria-label="Feedback summary"
        className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="rounded-[1.6rem] border border-brand-line/80 bg-white p-5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sky-soft text-brand-navy">
              <BarChart3 className="size-5" strokeWidth={2.2} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[1.85rem] leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                {analytics.suppressed
                  ? "—"
                  : formatFeedbackPercent(analytics.solved_rate)}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-brand-muted">Solved</p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-brand-muted">
            {analytics.suppressed
              ? `Hidden until at least ${FEEDBACK_MIN_RESPONSES} responses in this cohort.`
              : `${outcomes?.solved ?? 0} of ${analytics.response_count} responses said Yes.`}
          </p>
        </div>

        <div className="rounded-[1.6rem] border border-brand-line/80 bg-white p-5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sky-soft text-brand-blue-ink">
              <MessageSquareText className="size-5" strokeWidth={2.2} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[1.85rem] leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                {analytics.response_count}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-brand-muted">Responses</p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-brand-muted">
            From {analytics.eligible_count} completed{" "}
            {analytics.eligible_count === 1 ? "consultation" : "consultations"}{" "}
            in this period.
          </p>
        </div>

        <div className="rounded-[1.6rem] border border-brand-line/80 bg-white p-5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
              <Users className="size-5" strokeWidth={2.2} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[1.85rem] leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                {formatFeedbackPercent(analytics.response_rate)}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-brand-muted">
                Response rate
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-brand-muted">
            {analytics.response_count} of {analytics.eligible_count} eligible
            consultations. Silence is never counted as solved.
          </p>
        </div>

        <div className="rounded-[1.6rem] border border-brand-line/80 bg-white p-5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
              <Inbox className="size-5" strokeWidth={2.2} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[1.85rem] leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                {activeFollowUps}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-brand-muted">
                Active follow-ups
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-brand-muted">
            {activeFollowUps === 0 || !followUps.oldest_active_at ? (
              "No open follow-ups right now."
            ) : (
              <>
                Oldest opened{" "}
                <LocalDateTime
                  iso={followUps.oldest_active_at}
                  timeZone={analytics.time_zone}
                  className="font-semibold text-brand-navy"
                />
                .
              </>
            )}
          </p>
        </div>
      </section>

      {analytics.suppressed ? (
        <div className="flex items-start gap-3 rounded-2xl bg-brand-sand/55 px-4 py-3.5 text-sm leading-relaxed text-brand-muted">
          <Lock className="mt-0.5 size-4 shrink-0 text-brand-navy" aria-hidden="true" />
          <p>
            Outcome results are hidden until at least {FEEDBACK_MIN_RESPONSES}{" "}
            students respond in this cohort. You can still open individual
            responses below to follow up on specific cases.
          </p>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        {!analytics.suppressed && outcomes ? (
          <section className="rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
            <h3 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              How students answered
            </h3>
            <p className="mt-1 text-sm text-brand-muted">
              {outcomes.solved} Yes, {outcomes.partly} Partly, {outcomes.not_solved}{" "}
              Not yet.
            </p>
            <div
              className="mt-5 flex h-3 overflow-hidden rounded-full bg-brand-sand"
              aria-hidden="true"
            >
              {OUTCOME_ORDER.map((outcome) => {
                const value = outcomes[outcome];
                if (value === 0) return null;
                return (
                  <span
                    key={outcome}
                    className={OUTCOME_BAR_STYLES[outcome]}
                    style={{ width: `${(value / analytics.response_count) * 100}%` }}
                  />
                );
              })}
            </div>
            <ul className="mt-5 space-y-2.5">
              {OUTCOME_ORDER.map((outcome) => {
                const value = outcomes[outcome];
                return (
                  <li
                    key={outcome}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-brand-cream/55 px-3.5 py-2.5"
                  >
                    <span className="flex items-center gap-2 text-sm font-semibold text-brand-navy">
                      <span
                        className={cn("size-2.5 rounded-full", OUTCOME_BAR_STYLES[outcome])}
                        aria-hidden="true"
                      />
                      {FEEDBACK_OUTCOME_LABELS[outcome]}
                    </span>
                    <span className="text-sm font-bold text-brand-navy">
                      {value}
                      <span className="ml-1.5 text-xs font-semibold text-brand-muted">
                        {formatFeedbackPercent(
                          analytics.response_count > 0
                            ? (value / analytics.response_count) * 100
                            : null,
                        )}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <section className="rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
          <h3 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
            Follow-ups
          </h3>
          <p className="mt-1 text-sm text-brand-muted">
            Only students who ask for help enter the action queue.
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {(
              [
                ["open", followUps.open],
                ["contacted", followUps.contacted],
                ["resolved", followUps.resolved],
                ["closed", followUps.closed],
              ] as const
            ).map(([status, value]) => (
              <div key={status} className="rounded-2xl bg-brand-cream/55 px-3 py-2.5">
                <dt className="text-xs font-semibold text-brand-muted">
                  {FOLLOW_UP_STATUS_LABELS[status]}
                </dt>
                <dd className="mt-1 text-xl font-extrabold text-brand-navy">{value}</dd>
              </div>
            ))}
          </dl>
          {analytics.resolutions.length > 0 ? (
            <div className="mt-5">
              <p className="text-xs font-bold tracking-wide text-brand-muted uppercase">
                Resolved as
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {analytics.resolutions.map((item) => (
                  <li
                    key={item.code}
                    className="rounded-full border border-brand-navy/12 bg-white px-3 py-1.5 text-xs font-semibold text-brand-navy"
                  >
                    {FOLLOW_UP_RESOLUTION_LABELS[item.code as FeedbackResolutionCode] ??
                      feedbackReasonLabel(item.code)}{" "}
                    <span className="text-brand-muted">· {item.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-4 text-xs leading-relaxed text-brand-muted">
              Resolution reasons appear here after a follow-up is marked resolved.
            </p>
          )}
        </section>
      </div>

      {!analytics.suppressed ? (
        <section className="rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
          <h3 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
            What shaped the answers
          </h3>
          <p className="mt-1 text-sm text-brand-muted">
            Optional reasons students chose alongside their answer.
          </p>
          <div className="mt-5 grid gap-5 md:grid-cols-3">
            <div>
              <h4 className="text-sm font-extrabold text-brand-navy">What helped</h4>
              <p className="mt-0.5 text-xs text-brand-muted">From students who said Yes.</p>
              <div className="mt-3">
                <ReasonCountList
                  items={analytics.helped}
                  emptyCopy="No reasons selected yet."
                />
              </div>
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-brand-navy">Still missing</h4>
              <p className="mt-0.5 text-xs text-brand-muted">From students who said Partly.</p>
              <div className="mt-3">
                <ReasonCountList
                  items={analytics.partly_reasons}
                  emptyCopy="No reasons selected yet."
                />
              </div>
            </div>
            <div>
              <h4 className="text-sm font-extrabold text-brand-navy">Got in the way</h4>
              <p className="mt-0.5 text-xs text-brand-muted">From students who said Not yet.</p>
              <div className="mt-3">
                <ReasonCountList
                  items={analytics.barriers}
                  emptyCopy="No reasons selected yet."
                />
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {!analytics.suppressed && analytics.trend.length > 0 ? (
        <section className="rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
          <h3 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
            Weekly trend
          </h3>
          <p className="mt-1 text-sm text-brand-muted">
            Consultations grouped by week in {analytics.time_zone}.
          </p>
          <ul className="mt-5 space-y-3">
            {analytics.trend.map((point) => {
              const total = point.solved + point.partly + point.not_solved;
              return (
                <li
                  key={point.week_start}
                  className="grid gap-2 rounded-2xl bg-brand-cream/45 px-4 py-3 sm:grid-cols-[7.5rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4"
                >
                  <span className="text-xs font-bold text-brand-navy">
                    Week of {formatWeekStart(point.week_start)}
                  </span>
                  <span
                    className="flex h-2.5 overflow-hidden rounded-full bg-brand-sand"
                    aria-hidden="true"
                  >
                    {OUTCOME_ORDER.map((outcome) => {
                      const value = point[outcome];
                      if (value === 0) return null;
                      return (
                        <span
                          key={outcome}
                          className={OUTCOME_BAR_STYLES[outcome]}
                          style={{ width: `${(value / total) * 100}%` }}
                        />
                      );
                    })}
                  </span>
                  <span className="text-xs font-semibold whitespace-nowrap text-brand-muted">
                    {point.solved} Yes · {point.partly} Partly · {point.not_solved} Not
                    yet
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {analytics.by_tutor.length > 0 ? (
        <TutorTable
          rows={analytics.by_tutor}
          days={days}
          tutorId={tutorId}
        />
      ) : null}
    </div>
  );
}

function TutorTable({
  rows,
  days,
  tutorId,
}: {
  rows: TutorAnalyticsRow[];
  days: number;
  tutorId?: string;
}) {
  return (
    <section className="overflow-hidden rounded-[1.9rem] border border-brand-line/85 bg-white shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)]">
      <div className="border-b border-brand-line/70 px-5 py-5 sm:px-6">
        <h3 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
          By tutor
        </h3>
        <p className="mt-1 max-w-2xl text-sm text-brand-muted">
          Sorted by name, never by solve rate. Rows with fewer than{" "}
          {FEEDBACK_MIN_RESPONSES} responses keep their outcome breakdown
          hidden. Use this to spot where support may help, not as a ranking.
        </p>
      </div>
      <Table label="Feedback by tutor" className="min-w-[760px]">
          <TableHeader>
            <TableRow className="border-brand-line/80 bg-brand-sand/45 hover:bg-brand-sand/45">
              <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">Tutor</TableHead>
              <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">Eligible</TableHead>
              <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">Responses</TableHead>
              <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">Outcome split</TableHead>
              <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">Active follow-ups</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.tutor_id} className="border-brand-line/65">
                <TableCell className="px-4 py-3.5 align-top text-sm font-bold whitespace-normal text-brand-navy">
                  <Link
                    href={feedbackHref({
                      view: "all",
                      days,
                      tutor: row.tutor_id,
                    })}
                    className="underline decoration-brand-navy/20 underline-offset-4 hover:decoration-brand-navy focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
                  >
                    {row.tutor_name}
                  </Link>
                  {tutorId === row.tutor_id ? (
                    <span className="ml-2 text-xs font-semibold text-brand-muted">
                      filtered
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="px-4 py-3.5 align-top text-sm text-brand-muted">
                  {row.eligible_count}
                </TableCell>
                <TableCell className="px-4 py-3.5 align-top text-sm font-semibold text-brand-navy">
                  {row.response_count}
                </TableCell>
                <TableCell className="px-4 py-3.5 align-top text-sm whitespace-normal">
                  {row.outcomes ? (
                    <span className="font-semibold text-brand-navy">
                      {row.outcomes.solved} Yes · {row.outcomes.partly} Partly ·{" "}
                      {row.outcomes.not_solved} Not yet
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-muted">
                      <Lock className="size-3.5" aria-hidden="true" />
                      Not enough responses
                    </span>
                  )}
                </TableCell>
                <TableCell className="px-4 py-3.5 align-top text-sm text-brand-muted">
                  {row.active_follow_ups}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
      </Table>
    </section>
  );
}
