import { MessageSquareText, Quote } from "lucide-react";

import { FeedbackOutcomeBadge } from "@/components/feedback/outcome-badge";
import {
  STUDENT_FOLLOW_UP_MESSAGES,
  feedbackReasonLabel,
  type FeedbackOutcome,
  type FollowUpStatus,
} from "@/lib/feedback/taxonomy";

export function FeedbackAnswerSummary({
  outcome,
  reasonCodes,
  comment,
  followUpRequested,
  followUpStatus,
}: {
  outcome: FeedbackOutcome;
  reasonCodes: string[];
  comment: string | null;
  followUpRequested: boolean;
  followUpStatus: FollowUpStatus | null;
}) {
  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-brand-cream/60 px-4 py-4 sm:px-5">
        <p className="text-xs font-bold tracking-wide text-brand-muted uppercase">
          Your answer
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <FeedbackOutcomeBadge outcome={outcome} />
          <span className="text-sm font-semibold text-brand-navy">
            {outcome === "solved"
              ? "Yes, this consultation solved my problem."
              : outcome === "partly"
                ? "Partly — something is still missing."
                : "Not yet — the problem is still open."}
          </span>
        </div>
        {reasonCodes.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Reasons selected">
            {reasonCodes.map((code) => (
              <li
                key={code}
                className="rounded-full border border-brand-navy/12 bg-white px-3 py-1.5 text-xs font-semibold text-brand-navy"
              >
                {feedbackReasonLabel(code)}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="mt-3 text-xs text-brand-muted">
          {outcome === "solved"
            ? "Thanks for letting us know."
            : "Your answer helps the admin team see where to follow up."}
        </p>
      </div>

      <div>
        <p className="text-sm font-bold text-brand-navy">Your comment</p>
        {comment ? (
          <blockquote className="mt-2 flex items-start gap-2.5 rounded-2xl border border-brand-line/80 bg-white px-4 py-3.5 text-sm leading-relaxed whitespace-pre-wrap text-brand-navy">
            <Quote className="mt-0.5 size-4 shrink-0 text-brand-muted/70" aria-hidden="true" />
            <span>{comment}</span>
          </blockquote>
        ) : (
          <p className="mt-1.5 text-sm text-brand-muted">No comment added.</p>
        )}
      </div>

      {followUpRequested && followUpStatus ? (
        <div className="flex items-start gap-3 rounded-2xl border border-brand-blue/20 bg-brand-sky-soft/45 px-4 py-3.5 text-sm leading-relaxed text-brand-navy">
          <MessageSquareText className="mt-0.5 size-4 shrink-0 text-brand-blue-ink" aria-hidden="true" />
          <div>
            <p className="font-bold">Follow-up requested</p>
            <p className="mt-0.5 text-brand-muted">
              {STUDENT_FOLLOW_UP_MESSAGES[followUpStatus]}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
