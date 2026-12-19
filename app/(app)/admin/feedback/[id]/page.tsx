import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  CircleAlert,
  Flag,
  Inbox,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { FollowUpActions } from "@/components/feedback/follow-up-actions";
import { FollowUpNoteForm } from "@/components/feedback/follow-up-note-form";
import { ResponseModeration } from "@/components/feedback/response-moderation";
import { StudentIdentityCard } from "@/components/feedback/student-identity-card";
import { FeedbackOutcomeBadge } from "@/components/feedback/outcome-badge";
import { StatusBadge } from "@/components/consultations/status-badge";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getFeedbackCase } from "@/lib/feedback/server";
import {
  FOLLOW_UP_RESOLUTION_LABELS,
  FOLLOW_UP_STATUS_LABELS,
  FOLLOW_UP_STATUS_STYLES,
  feedbackReasonLabel,
} from "@/lib/feedback/taxonomy";
import { uuidSchema } from "@/lib/operations/validation";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Feedback case",
  description: "Review a student's feedback response and manage follow-up.",
};

type FeedbackCasePageProps = {
  params: Promise<{ id: string }>;
};

export default async function FeedbackCasePage({ params }: FeedbackCasePageProps) {
  const { supabase } = await requirePermission(PERMISSIONS.feedbackTriage);
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();

  const [data, policy] = await Promise.all([
    getFeedbackCase(supabase, id),
    getSchedulingPolicy(supabase, "admin/feedback/case"),
  ]);
  if (!data) notFound();

  const { feedback, consultation, tutor, student, follow_up: followUp, notes } = data;
  const voided = Boolean(feedback.voided_at);
  const flagged = Boolean(feedback.flagged_at);

  return (
    <div className="space-y-6">
      <header className="enter-rise">
        <Link
          href="/admin/feedback"
          className="touch-target inline-flex items-center gap-1.5 rounded-full text-sm font-semibold text-brand-muted transition-colors hover:text-brand-navy focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to feedback
        </Link>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
            {followUp ? "Follow-up case" : "Feedback response"}
          </p>
          <FeedbackOutcomeBadge outcome={feedback.outcome} />
          {followUp ? (
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2.5 py-1 text-xs leading-none font-bold ring-1 ring-inset",
                FOLLOW_UP_STATUS_STYLES[followUp.status],
              )}
            >
              {FOLLOW_UP_STATUS_LABELS[followUp.status]}
            </span>
          ) : null}
          {flagged ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-sand px-2.5 py-1 text-xs leading-none font-bold text-status-cancelled ring-1 ring-status-cancelled-ring/60 ring-inset">
              <Flag className="size-3.5" aria-hidden="true" />
              Flagged
            </span>
          ) : null}
          {voided ? (
            <span className="inline-flex items-center rounded-full bg-brand-sand px-2.5 py-1 text-xs leading-none font-bold text-status-cancelled ring-1 ring-status-cancelled-ring/60 ring-inset">
              Voided
            </span>
          ) : null}
        </div>
        <h1 className="mt-4 text-[2rem] leading-[1.08] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.35rem]">
          {followUp ? "Follow-up case" : "Feedback response"}
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.96rem] leading-relaxed text-brand-muted">
          Submitted{" "}
          <LocalDateTime
            iso={feedback.created_at}
            timeZone={policy.timeZone}
            className="font-semibold text-brand-navy"
          />
          {feedback.updated_at !== feedback.created_at ? (
            <>
              {" "}· edited{" "}
              <LocalDateTime
                iso={feedback.updated_at}
                timeZone={policy.timeZone}
                className="font-semibold text-brand-navy"
              />
            </>
          ) : null}
          . Only triage staff can see this page.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-5">
          <section className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
            <p className="text-xs font-bold tracking-wide text-brand-muted uppercase">
              Did this consultation solve their problem?
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              <FeedbackOutcomeBadge outcome={feedback.outcome} />
              <span className="text-base font-extrabold tracking-[-0.015em] text-brand-navy">
                {feedback.outcome === "solved"
                  ? "Yes, it solved the problem."
                  : feedback.outcome === "partly"
                    ? "Partly — something is still missing."
                    : "Not yet — the problem is still open."}
              </span>
            </div>

            {feedback.reason_codes.length > 0 ? (
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Reasons selected">
                {feedback.reason_codes.map((code) => (
                  <li
                    key={code}
                    className="rounded-full border border-brand-navy/12 bg-brand-cream/50 px-3 py-1.5 text-xs font-semibold text-brand-navy"
                  >
                    {feedbackReasonLabel(code)}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="mt-5 border-t border-brand-line/70 pt-5">
              <p className="text-sm font-bold text-brand-navy">Student comment</p>
              {feedback.comment ? (
                <p className="mt-2 max-w-3xl text-[0.96rem] leading-relaxed whitespace-pre-wrap text-brand-navy">
                  {feedback.comment}
                </p>
              ) : (
                <p className="mt-2 text-sm text-brand-muted">No comment left.</p>
              )}
            </div>

            {feedback.flag_reason && !voided ? (
              <p className="mt-4 flex items-start gap-2 rounded-2xl bg-brand-sand/60 px-4 py-3 text-sm leading-relaxed text-status-cancelled">
                <Flag className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  <span className="font-bold">Flagged for review:</span>{" "}
                  {feedback.flag_reason}
                </span>
              </p>
            ) : null}
            {feedback.void_reason ? (
              <p className="mt-4 flex items-start gap-2 rounded-2xl bg-brand-sand/60 px-4 py-3 text-sm leading-relaxed text-status-cancelled">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  <span className="font-bold">Voided:</span> {feedback.void_reason}
                </span>
              </p>
            ) : null}
          </section>

          <section className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
            <h2 className="text-base font-extrabold tracking-[-0.015em] text-brand-navy">
              Consultation
            </h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-brand-muted">Tutor</dt>
                <dd className="mt-0.5 font-bold text-brand-navy">{tutor.display_name}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-brand-muted">Scheduled</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-semibold text-brand-navy">
                  <CalendarClock className="size-4 text-brand-blue-ink" aria-hidden="true" />
                  <LocalDateTime
                    iso={consultation.scheduled_at}
                    timeZone={consultation.time_zone}
                  />
                  <span className="rounded-full bg-brand-sand px-2 py-0.5 text-xs font-semibold text-brand-muted">
                    {consultation.duration_minutes} min
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-brand-muted">Status</dt>
                <dd className="mt-1.5">
                  <StatusBadge status={consultation.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-brand-muted">Consultation ID</dt>
                <dd className="mt-0.5 font-mono text-xs break-all text-brand-muted">
                  {consultation.id}
                </dd>
              </div>
            </dl>
            <div className="mt-4 border-t border-brand-line/70 pt-4">
              <p className="text-xs font-semibold text-brand-muted">
                Consultation brief
              </p>
              {consultation.brief ? (
                <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-brand-navy">
                  {consultation.brief}
                </p>
              ) : (
                <p className="mt-1.5 text-sm leading-relaxed text-brand-muted">
                  Full briefs aren’t shown to this role.
                </p>
              )}
            </div>
          </section>

          {followUp ? (
            <section className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold tracking-[-0.015em] text-brand-navy">
                    Follow-up
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-brand-muted">
                    Status changes appear on the student’s feedback page. Contact
                    happens through your normal email or phone process.
                  </p>
                </div>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2.5 py-1 text-xs leading-none font-bold ring-1 ring-inset",
                    FOLLOW_UP_STATUS_STYLES[followUp.status],
                  )}
                >
                  {FOLLOW_UP_STATUS_LABELS[followUp.status]}
                </span>
              </div>

              <dl className="mt-4 grid gap-3 rounded-2xl bg-brand-cream/50 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold text-brand-muted">Assignee</dt>
                  <dd className="mt-0.5 font-bold text-brand-navy">
                    {followUp.assignee_name}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-brand-muted">Opened</dt>
                  <dd className="mt-0.5 font-semibold text-brand-navy">
                    <LocalDateTime iso={followUp.opened_at} timeZone={policy.timeZone} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-brand-muted">First contacted</dt>
                  <dd className="mt-0.5 font-semibold text-brand-navy">
                    {followUp.first_contacted_at ? (
                      <LocalDateTime
                        iso={followUp.first_contacted_at}
                        timeZone={policy.timeZone}
                      />
                    ) : (
                      "Not yet"
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-brand-muted">Closed</dt>
                  <dd className="mt-0.5 font-semibold text-brand-navy">
                    {followUp.closed_at ? (
                      <LocalDateTime
                        iso={followUp.closed_at}
                        timeZone={policy.timeZone}
                      />
                    ) : (
                      "Still open"
                    )}
                  </dd>
                </div>
                {followUp.resolution_code ? (
                  <div>
                    <dt className="text-xs font-semibold text-brand-muted">Resolution</dt>
                    <dd className="mt-0.5 font-bold text-brand-navy">
                      {FOLLOW_UP_RESOLUTION_LABELS[followUp.resolution_code]}
                    </dd>
                  </div>
                ) : null}
                {followUp.resolution_note ? (
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-semibold text-brand-muted">Resolution note</dt>
                    <dd className="mt-0.5 leading-relaxed whitespace-pre-wrap text-brand-navy">
                      {followUp.resolution_note}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <div className="mt-5 border-t border-brand-line/70 pt-5">
                <h3 className="text-sm font-extrabold text-brand-navy">Actions</h3>
                {voided ? (
                  <p className="mt-2 text-sm leading-relaxed text-brand-muted">
                    This response was voided. Its follow-up is closed and can’t
                    be updated.
                  </p>
                ) : (
                  <div className="mt-3">
                    <FollowUpActions feedbackId={feedback.id} status={followUp.status} />
                  </div>
                )}
              </div>

              <div className="mt-6 border-t border-brand-line/70 pt-5">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
                  <MessageSquareText className="size-4 text-brand-blue-ink" aria-hidden="true" />
                  Internal notes
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-brand-muted">
                  Only triage staff can read these. They never appear on the
                  student’s page or the tutor’s summary.
                </p>
                {notes.length > 0 ? (
                  <ul className="mt-4 space-y-2.5">
                    {notes.map((note) => (
                      <li
                        key={note.id}
                        className="rounded-2xl border border-brand-line/75 bg-brand-cream/45 px-4 py-3"
                      >
                        <p className="text-sm leading-relaxed whitespace-pre-wrap text-brand-navy">
                          {note.body}
                        </p>
                        <p className="mt-2 text-xs font-semibold text-brand-muted">
                          {note.author_name} ·{" "}
                          <LocalDateTime
                            iso={note.created_at}
                            timeZone={policy.timeZone}
                          />
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-brand-muted">No internal notes yet.</p>
                )}
                {!voided ? <FollowUpNoteForm feedbackId={feedback.id} /> : null}
              </div>
            </section>
          ) : (
            <section className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
                  <Inbox className="size-4.5" strokeWidth={2.1} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-extrabold tracking-[-0.015em] text-brand-navy">
                    No follow-up requested
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-brand-muted">
                    This student didn’t ask for help, so there’s no action queue
                    item. Contact isn’t automatic. If a pattern needs attention,
                    review it alongside the analytics and your usual support
                    process.
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>

        <aside className="space-y-5">
          <StudentIdentityCard feedbackId={feedback.id} initial={student} />

          <section className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_20px_50px_-42px_rgba(12,49,102,0.35)]">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-brand-sand text-brand-navy">
                <ShieldCheck className="size-4" aria-hidden="true" />
              </span>
              <h2 className="text-base font-extrabold tracking-[-0.015em] text-brand-navy">
                Privacy reminder
              </h2>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-brand-muted">
              Raw comments and individual answers are never shown to tutors.
              Share themes, not quotes, unless the student agrees. Every reveal,
              flag, void and follow-up change is recorded in the audit log.
            </p>
          </section>

          <ResponseModeration
            feedbackId={feedback.id}
            flagged={flagged}
            voided={voided}
          />
        </aside>
      </div>
    </div>
  );
}
