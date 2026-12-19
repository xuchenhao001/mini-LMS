import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  CircleAlert,
  Hourglass,
  Lock,
  type LucideIcon,
} from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { FeedbackAnswerSummary } from "@/components/feedback/feedback-answer-summary";
import { FeedbackForm } from "@/components/feedback/feedback-form";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getMyFeedbackPage } from "@/lib/feedback/server";
import { FEEDBACK_RESPONSE_WINDOW_DAYS } from "@/lib/feedback/taxonomy";
import type { StudentFeedbackPageData } from "@/lib/feedback/types";
import { uuidSchema } from "@/lib/operations/validation";

export const metadata: Metadata = {
  title: "Consultation feedback",
  description: "Tell us whether your consultation solved your problem.",
};

type FeedbackPageProps = {
  params: Promise<{ consultationId: string }>;
};

function PageMessage({
  icon: Icon,
  title,
  children,
  tone = "neutral",
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
  tone?: "neutral" | "warning";
}) {
  return (
    <section
      className={`rounded-[1.75rem] border p-6 sm:p-8 ${
        tone === "warning"
          ? "border-status-cancelled-ring/60 bg-brand-sand/45"
          : "border-brand-line/85 bg-white"
      }`}
    >
      <span
        className={`flex size-12 items-center justify-center rounded-2xl ${
          tone === "warning"
            ? "bg-white text-status-cancelled"
            : "bg-brand-sky-soft text-brand-blue-ink"
        }`}
      >
        <Icon className="size-6" strokeWidth={2.1} aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-xl font-extrabold tracking-[-0.02em] text-brand-navy">
        {title}
      </h2>
      <div className="mt-2 max-w-xl text-[0.95rem] leading-relaxed text-brand-muted">
        {children}
      </div>
      <Button asChild variant="outline" size="lg" className="mt-6 border-brand-navy/15">
        <Link href="/dashboard">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to dashboard
        </Link>
      </Button>
    </section>
  );
}

function FeedbackContext({ data }: { data: StudentFeedbackPageData }) {
  return (
    <div className="rounded-[1.5rem] border border-brand-line/80 bg-white/75 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold tracking-wide text-brand-muted uppercase">
            Consultation
          </p>
          <p className="mt-1 text-base font-extrabold tracking-[-0.015em] text-brand-navy">
            With {data.consultation.tutor_name}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-brand-navy/85">
            <CalendarClock className="size-4 shrink-0 text-brand-blue-ink" aria-hidden="true" />
            <LocalDateTime
              iso={data.consultation.scheduled_at}
              timeZone={data.consultation.time_zone}
            />
            <span className="rounded-full bg-brand-sand px-2 py-0.5 text-xs font-semibold text-brand-muted">
              {data.consultation.duration_minutes} min
            </span>
          </p>
        </div>
        <p className="max-w-md text-sm leading-relaxed text-brand-muted">
          {data.consultation.reason}
        </p>
      </div>
    </div>
  );
}

export default async function FeedbackPage({ params }: FeedbackPageProps) {
  const { supabase, user } = await requirePermission(PERMISSIONS.feedbackReadOwn);
  const { consultationId } = await params;

  if (!uuidSchema.safeParse(consultationId).success) {
    notFound();
  }

  const data = await getMyFeedbackPage(supabase, consultationId);
  if (!data) notFound();

  const { consultation, invite, feedback } = data;

  let heading = "Did this consultation solve your problem?";
  let content: React.ReactNode;

  if (feedback?.voided_at) {
    heading = "Feedback response";
    content = (
      <PageMessage icon={CircleAlert} title="This response is no longer counted" tone="warning">
        The admin team voided this response, so it isn’t included in reporting.
        If you think this was a mistake, contact the admin team.
      </PageMessage>
    );
  } else if (feedback?.editable) {
    heading = "Your feedback";
    content = (
      <FeedbackForm
        consultationId={consultation.id}
        studentEmail={user.email}
        initial={{
          outcome: feedback.outcome,
          reasonCodes: feedback.reason_codes,
          comment: feedback.comment,
          followUpRequested: feedback.follow_up_requested,
          followUpStatus: feedback.follow_up_status,
        }}
      />
    );
  } else if (feedback) {
    heading = "Your feedback";
    content = (
      <section className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-48px_rgba(12,49,102,0.4)] sm:p-8">
        <FeedbackAnswerSummary
          outcome={feedback.outcome}
          reasonCodes={feedback.reason_codes}
          comment={feedback.comment}
          followUpRequested={feedback.follow_up_requested}
          followUpStatus={feedback.follow_up_status}
        />
        <p className="mt-5 flex items-start gap-2 rounded-2xl bg-brand-sand/55 px-4 py-3 text-xs leading-relaxed text-brand-muted">
          <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          This answer is now read-only. You could edit it for seven days after
          your first submission.
        </p>
      </section>
    );
  } else if (consultation.status === "scheduled") {
    content = (
      <PageMessage icon={Hourglass} title="Feedback opens after your consultation">
        Once your tutor marks the consultation as completed, you’ll be able to
        tell us whether it solved your problem for {FEEDBACK_RESPONSE_WINDOW_DAYS}{" "}
        days.
      </PageMessage>
    );
  } else if (consultation.status === "cancelled" || consultation.status === "no_show") {
    content = (
      <PageMessage icon={CircleAlert} title="This consultation didn’t go ahead" tone="warning">
        Feedback is only collected for completed consultations. You can book a
        new consultation if you still need help.
      </PageMessage>
    );
  } else if (!invite) {
    content = (
      <PageMessage icon={Lock} title="Feedback isn’t open for this consultation">
        This consultation was completed before feedback requests were switched
        on, or feedback isn’t available for it.
      </PageMessage>
    );
  } else if (invite.state === "not_open") {
    content = (
      <PageMessage icon={Hourglass} title="Feedback opens after the consultation finishes">
        You can answer from{" "}
        <LocalDateTime
          iso={invite.available_at}
          timeZone={consultation.time_zone}
          className="font-semibold text-brand-navy"
        />
        . We’ll remind you on your dashboard.
      </PageMessage>
    );
  } else if (invite.state === "expired" || invite.state === "submitted") {
    content = (
      <PageMessage icon={Hourglass} title="The feedback window has closed">
        Feedback for this consultation closed on{" "}
        <LocalDateTime
          iso={invite.expires_at}
          timeZone={consultation.time_zone}
          className="font-semibold text-brand-navy"
        />
        . If you still need help, you can book another consultation.
      </PageMessage>
    );
  } else {
    content = (
      <FeedbackForm
        consultationId={consultation.id}
        studentEmail={user.email}
      />
    );
  }

  return (
    <div className="space-y-6">
      <header className="enter-rise">
        <Link
          href="/dashboard"
          className="touch-target inline-flex items-center gap-1.5 rounded-full text-sm font-semibold text-brand-muted transition-colors hover:text-brand-navy focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to dashboard
        </Link>
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
          Consultation feedback
        </p>
        <h1 className="mt-4 text-[2rem] leading-[1.08] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.4rem]">
          {heading}
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.96rem] leading-relaxed text-brand-muted">
          {feedback
            ? "Review or update your answer. Your tutor only sees grouped trends."
            : "Your honest answer helps the admin team see what is working and where students need more help."}
        </p>
      </header>

      <FeedbackContext data={data} />

      {content}
    </div>
  );
}
