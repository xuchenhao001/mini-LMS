import Link from "next/link";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Flag,
  Inbox,
} from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { FeedbackOutcomeBadge } from "@/components/feedback/outcome-badge";
import { Button } from "@/components/ui/button";
import { FEEDBACK_PAGE_SIZE, feedbackHref } from "@/lib/feedback/links";
import type { listFeedbackResponses } from "@/lib/feedback/server";
import {
  FEEDBACK_VIEWS,
  FEEDBACK_VIEW_LABELS,
  FOLLOW_UP_RESOLUTION_LABELS,
  FOLLOW_UP_STATUS_LABELS,
  FOLLOW_UP_STATUS_STYLES,
  feedbackReasonLabel,
  type FeedbackView,
  type FollowUpStatus,
} from "@/lib/feedback/taxonomy";
import type { FeedbackResponseListItem } from "@/lib/feedback/types";
import { cn } from "@/lib/utils";

function FollowUpBadge({ status }: { status: FollowUpStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs leading-none font-bold whitespace-nowrap ring-1 ring-inset",
        FOLLOW_UP_STATUS_STYLES[status],
      )}
    >
      {FOLLOW_UP_STATUS_LABELS[status]}
    </span>
  );
}

export function ResponsesBrowser({
  responses,
  view,
  days,
  tutorId,
  page,
  totalPages,
  timeZone,
}: {
  responses: Awaited<ReturnType<typeof listFeedbackResponses>>;
  view: FeedbackView;
  days: number;
  tutorId?: string;
  page: number;
  totalPages: number;
  timeZone: string;
}) {
  const start =
    responses.total === 0 ? 0 : (page - 1) * FEEDBACK_PAGE_SIZE + 1;
  const end = Math.min(page * FEEDBACK_PAGE_SIZE, responses.total);

  const emptyCopy: Record<FeedbackView, string> = {
    help_requested:
      "No students have asked for help in this period. Only explicit follow-up requests appear here; check All responses or Not yet to review other answers.",
    all: "No feedback responses in this period.",
    not_solved: "No Not yet responses in this period.",
    flagged: "No responses are flagged for review.",
    voided: "No responses have been voided.",
  };

  return (
    <section
      aria-labelledby="responses-heading"
      className="space-y-4"
    >
      <div>
        <h2
          id="responses-heading"
          className="text-xl font-extrabold tracking-[-0.025em] text-brand-navy sm:text-2xl"
        >
          Responses
        </h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-brand-muted">
          Open a response to read the comment, reveal the student when needed,
          or manage its follow-up.
        </p>
      </div>

      <nav aria-label="Feedback views" className="flex flex-wrap gap-2">
        {FEEDBACK_VIEWS.map((item) => {
          const active = item === view;
          return (
            <Link
              key={item}
              href={feedbackHref({ view: item, days, tutor: tutorId })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "touch-target inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                active
                  ? "bg-brand-navy text-white"
                  : "bg-white text-brand-muted ring-1 ring-brand-line hover:text-brand-navy",
              )}
            >
              {active ? (
                <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-sky" />
              ) : null}
              {FEEDBACK_VIEW_LABELS[item]}
            </Link>
          );
        })}
      </nav>

      <div className="overflow-hidden rounded-[1.9rem] border border-brand-line/85 bg-white shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)]">
        {responses.items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
              <Inbox className="size-5.5" strokeWidth={2.1} aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              {responses.total > 0 ? "No responses on this page" : "Nothing here yet"}
            </h3>
            <p className="mx-auto mt-1.5 max-w-lg text-sm leading-relaxed text-brand-muted">
              {responses.total > 0
                ? `There are ${responses.total} ${responses.total === 1 ? "response" : "responses"} in this view.`
                : emptyCopy[view]}
            </p>
            {responses.total > 0 && page > 1 ? (
              <Button asChild variant="outline" size="sm" className="mt-4 border-brand-navy/15">
                <Link href={feedbackHref({ view, days, tutor: tutorId })}>
                  Go to the first page
                </Link>
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-brand-line/70">
            {responses.items.map((item) => (
              <ResponseRow key={item.feedback_id} item={item} timeZone={timeZone} />
            ))}
          </ul>
        )}

        {responses.total > 0 ? (
          <div className="flex flex-col gap-3 border-t border-brand-line/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-sm text-brand-muted">
              Showing{" "}
              <span className="font-bold text-brand-navy">
                {start}–{end}
              </span>{" "}
              of <span className="font-bold text-brand-navy">{responses.total}</span>{" "}
              {responses.total === 1 ? "response" : "responses"}
            </p>
            {totalPages > 1 ? (
              <div className="flex items-center gap-2">
                {page > 1 ? (
                  <Button asChild variant="outline" size="sm" className="border-brand-navy/15 bg-white">
                    <Link
                      href={feedbackHref({ view, days, tutor: tutorId, page: page - 1 })}
                      rel="prev"
                    >
                      <ChevronLeft className="size-4" aria-hidden="true" />
                      Previous
                    </Link>
                  </Button>
                ) : (
                  <Button type="button" variant="outline" size="sm" disabled className="border-brand-navy/15 bg-white">
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    Previous
                  </Button>
                )}
                <span
                  aria-current="page"
                  className="px-1 text-xs font-bold text-brand-navy"
                >
                  Page {page} of {totalPages}
                </span>
                {page < totalPages ? (
                  <Button asChild variant="outline" size="sm" className="border-brand-navy/15 bg-white">
                    <Link
                      href={feedbackHref({ view, days, tutor: tutorId, page: page + 1 })}
                      rel="next"
                    >
                      Next
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : (
                  <Button type="button" variant="outline" size="sm" disabled className="border-brand-navy/15 bg-white">
                    Next
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function ResponseRow({
  item,
  timeZone,
}: {
  item: FeedbackResponseListItem;
  timeZone: string;
}) {
  return (
    <li className="p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <FeedbackOutcomeBadge outcome={item.outcome} />
            {item.follow_up_status ? (
              <FollowUpBadge status={item.follow_up_status} />
            ) : null}
            {item.flagged_at ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-sand px-2.5 py-1 text-xs leading-none font-bold text-status-cancelled ring-1 ring-status-cancelled-ring/60 ring-inset">
                <Flag className="size-3.5" aria-hidden="true" />
                Flagged
              </span>
            ) : null}
            {item.voided_at ? (
              <span className="inline-flex items-center rounded-full bg-brand-sand px-2.5 py-1 text-xs leading-none font-bold text-status-cancelled ring-1 ring-status-cancelled-ring/60 ring-inset">
                Voided
              </span>
            ) : null}
          </div>
          <p className="mt-2.5 text-sm font-bold break-words text-brand-navy">
            {item.student_hidden
              ? "Student (hidden)"
              : `${item.student_name} · ${item.student_email ?? "No email"}`}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-brand-muted">
            Tutor: {item.tutor_name} · Consultation{" "}
            <LocalDateTime
              iso={item.scheduled_at}
              timeZone={item.time_zone || timeZone}
              className="font-semibold text-brand-navy"
            />{" "}
            · Submitted{" "}
            <LocalDateTime
              iso={item.created_at}
              timeZone={timeZone}
              className="font-semibold text-brand-navy"
            />
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="shrink-0 border-brand-navy/15 bg-white">
          <Link href={`/admin/feedback/${item.feedback_id}`}>
            {item.follow_up_status ? "Open case" : "View response"}
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        </Button>
      </div>

      {item.reason_codes.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Reasons selected">
          {item.reason_codes.map((code) => (
            <li
              key={code}
              className="rounded-full border border-brand-navy/12 bg-brand-cream/45 px-2.5 py-1 text-xs font-semibold text-brand-navy"
            >
              {feedbackReasonLabel(code)}
            </li>
          ))}
        </ul>
      ) : null}

      {item.comment ? (
        <p className="mt-3 line-clamp-3 max-w-3xl text-sm leading-relaxed whitespace-pre-wrap text-brand-muted">
          {item.comment}
        </p>
      ) : (
        <p className="mt-3 text-sm text-brand-muted">No comment left.</p>
      )}

      {item.flag_reason ? (
        <p className="mt-2 text-xs font-medium text-status-cancelled">
          Flag reason: {item.flag_reason}
        </p>
      ) : null}
      {item.void_reason ? (
        <p className="mt-2 text-xs font-medium text-status-cancelled">
          Void reason: {item.void_reason}
        </p>
      ) : null}
      {item.follow_up_status ? (
        <p className="mt-2 text-xs text-brand-muted">
          Follow-up: {FOLLOW_UP_STATUS_LABELS[item.follow_up_status]} ·{" "}
          {item.assignee_name}
          {item.resolution_code
            ? ` · ${FOLLOW_UP_RESOLUTION_LABELS[item.resolution_code]}`
            : ""}
        </p>
      ) : null}
    </li>
  );
}

