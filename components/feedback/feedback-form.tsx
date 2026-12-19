"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CircleCheck,
  Loader2,
  Lock,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { FormField, fieldTextareaClass } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import { saveFeedbackRequest } from "@/lib/feedback/client";
import {
  FEEDBACK_COMMENT_MAX_LENGTH,
  FEEDBACK_OUTCOME_CARDS,
  FEEDBACK_REASON_CODES,
  FEEDBACK_REASON_PROMPTS,
  feedbackReasonsForOutcome,
  type FeedbackOutcome,
  type FeedbackReasonCode,
  type FollowUpStatus,
} from "@/lib/feedback/taxonomy";
import { cn } from "@/lib/utils";

type SavedState = {
  edited: boolean;
  outcome: FeedbackOutcome;
  followUpRequested: boolean;
  followUpStatus: FollowUpStatus | null;
};

type FeedbackFormProps = {
  consultationId: string;
  studentEmail: string | null;
  initial?: {
    outcome: FeedbackOutcome;
    reasonCodes: string[];
    comment: string | null;
    followUpRequested: boolean;
    followUpStatus: FollowUpStatus | null;
  };
};

const OUTCOME_ERROR_ID = "feedback-outcome-error";
const REASONS_ERROR_ID = "feedback-reasons-error";

export function FeedbackForm({
  consultationId,
  studentEmail,
  initial,
}: FeedbackFormProps) {
  const router = useRouter();
  const [outcome, setOutcome] = useState<FeedbackOutcome | null>(
    initial?.outcome ?? null,
  );
  const [reasonCodes, setReasonCodes] = useState<FeedbackReasonCode[]>(
    () =>
      (initial?.reasonCodes ?? []).filter((code): code is FeedbackReasonCode =>
        (FEEDBACK_REASON_CODES as readonly string[]).includes(code),
      ),
  );
  const [comment, setComment] = useState(initial?.comment ?? "");
  const [followUpRequested, setFollowUpRequested] = useState(
    initial?.followUpRequested ?? false,
  );
  const [outcomeError, setOutcomeError] = useState<string | undefined>();
  const [reasonsError, setReasonsError] = useState<string | undefined>();
  const [commentError, setCommentError] = useState<string | undefined>();
  const [followUpError, setFollowUpError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState<SavedState | null>(null);

  const editing = Boolean(initial);
  const followUpLocked =
    initial?.followUpStatus === "contacted" ||
    initial?.followUpStatus === "resolved";
  const commentId = `feedback-comment-${consultationId}`;

  function chooseOutcome(next: FeedbackOutcome) {
    setOutcome(next);
    setOutcomeError(undefined);
    setReasonsError(undefined);
    setFollowUpError(undefined);
    setSubmitError(undefined);

    const allowed = new Set(
      feedbackReasonsForOutcome(next).map((reason) => reason.code),
    );
    setReasonCodes((current) => current.filter((code) => allowed.has(code)));

    if (next === "solved" && !followUpLocked) {
      setFollowUpRequested(false);
    }
  }

  function toggleReason(code: FeedbackReasonCode, checked: boolean) {
    setReasonsError(undefined);
    if (checked) {
      if (reasonCodes.includes(code)) return;
      if (reasonCodes.length >= 4) {
        setReasonsError("Choose up to 4 reasons.");
        return;
      }
      setReasonCodes([...reasonCodes, code]);
      return;
    }
    setReasonCodes(reasonCodes.filter((item) => item !== code));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    if (!outcome) {
      setOutcomeError("Choose Yes, Partly or Not yet.");
      return;
    }

    setOutcomeError(undefined);
    setReasonsError(undefined);
    setCommentError(undefined);
    setFollowUpError(undefined);
    setSubmitError(undefined);
    setPending(true);

    const sendFollowUp =
      outcome === "solved" && !followUpLocked ? false : followUpRequested;
    const result = await saveFeedbackRequest(consultationId, {
      outcome,
      reasonCodes,
      comment: comment.trim() || undefined,
      followUpRequested: sendFollowUp,
    });
    setPending(false);

    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      const fieldErrors = result.fieldErrors ?? {};
      const outcomeMessage = fieldErrors.outcome?.[0];
      const reasonsMessage = fieldErrors.reasonCodes?.[0];
      const commentMessage = fieldErrors.comment?.[0];
      const followUpMessage = fieldErrors.followUpRequested?.[0];
      setOutcomeError(outcomeMessage);
      setReasonsError(reasonsMessage);
      setCommentError(commentMessage);
      setFollowUpError(followUpMessage);
      if (
        !outcomeMessage &&
        !reasonsMessage &&
        !commentMessage &&
        !followUpMessage
      ) {
        setSubmitError(result.message);
      }
      return;
    }

    setSaved({
      edited: result.data.edited === true || editing,
      outcome: result.data.outcome,
      followUpRequested: result.data.follow_up_requested,
      followUpStatus: result.data.follow_up_status,
    });
    router.refresh();
  }

  function savedCopy(state: SavedState): string {
    if (state.followUpRequested) {
      const email = studentEmail ?? "your account email";
      switch (state.followUpStatus) {
        case "contacted":
          return "An admin is already handling your follow-up request.";
        case "resolved":
          return "Your follow-up request has been resolved. Your tutor only sees grouped trends.";
        case "closed":
          return "Your follow-up request is closed.";
        default:
          return `An admin will reply to ${email}. Your tutor is not notified of this request.`;
      }
    }
    if (state.outcome === "not_solved") {
      return "It helps us see where consultations can do better. If you’re still stuck, you can book another consultation or return here to ask for help.";
    }
    return "We use answers like yours to improve consultations for students.";
  }

  if (saved) {
    return (
      <section
        aria-live="polite"
        className="rounded-[1.75rem] border border-brand-line/85 bg-white p-6 shadow-[0_24px_60px_-48px_rgba(12,49,102,0.4)] sm:p-8"
      >
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand-lime text-brand-navy">
          <CircleCheck className="size-7" strokeWidth={2.2} aria-hidden="true" />
        </span>
        <h2 className="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-brand-navy">
          {saved.edited
            ? "Your changes are saved."
            : "Thanks — your feedback is saved."}
        </h2>
        <p className="mt-2.5 max-w-xl text-[0.96rem] leading-relaxed text-brand-muted">
          {savedCopy(saved)}
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <Button
            type="button"
            size="lg"
            onClick={() => {
              router.push("/dashboard");
              router.refresh();
            }}
          >
            Back to dashboard
          </Button>
          {saved.outcome !== "solved" ? (
            <Button asChild variant="outline" size="lg" className="border-brand-navy/15">
              <Link href="/consultations/new">Book another consultation</Link>
            </Button>
          ) : null}
        </div>
        <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-brand-muted">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          You can change this answer for 7 days from your first submission.
        </p>
      </section>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-48px_rgba(12,49,102,0.4)] sm:p-8"
    >
      <div className="flex items-start gap-3 rounded-2xl bg-brand-sand/55 px-4 py-3.5 text-sm leading-relaxed text-brand-muted">
        <Lock className="mt-0.5 size-4 shrink-0 text-brand-navy" aria-hidden="true" />
        <p>
          <span className="font-semibold text-brand-navy">
            Your tutor sees grouped trends only.
          </span>{" "}
          Only you and the admin team can see your answer and comment.
        </p>
      </div>

      <fieldset
        className="mt-7"
        aria-describedby={outcomeError ? OUTCOME_ERROR_ID : undefined}
      >
        <legend className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy sm:text-xl">
          Did this consultation solve your problem?
        </legend>
        <div className="mt-3.5 grid gap-2.5">
          {FEEDBACK_OUTCOME_CARDS.map((option) => {
            const selected = outcome === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  "flex cursor-pointer items-start gap-3.5 rounded-2xl border px-4 py-3.5 transition-colors duration-150 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/40",
                  selected
                    ? "border-brand-navy bg-brand-sky-soft/55"
                    : "border-brand-navy/12 bg-white hover:border-brand-navy/25 hover:bg-brand-cream/40",
                )}
              >
                <input
                  type="radio"
                  name={`feedback-outcome-${consultationId}`}
                  value={option.value}
                  checked={selected}
                  onChange={() => chooseOutcome(option.value)}
                  disabled={pending}
                  className="mt-0.5 size-5 shrink-0 accent-brand-navy"
                />
                <span className="min-w-0">
                  <span className="block text-base font-bold text-brand-navy">
                    {option.label}
                  </span>
                  <span className="mt-0.5 block text-sm leading-relaxed text-brand-muted">
                    {option.description}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        {outcomeError ? (
          <p
            id={OUTCOME_ERROR_ID}
            role="alert"
            className="mt-2 text-sm font-medium text-destructive"
          >
            {outcomeError}
          </p>
        ) : null}
      </fieldset>

      {outcome ? (
        <div className="mt-7 space-y-7">
          <fieldset aria-describedby={reasonsError ? REASONS_ERROR_ID : undefined}>
            <legend className="text-base font-extrabold tracking-[-0.01em] text-brand-navy">
              {FEEDBACK_REASON_PROMPTS[outcome]}{" "}
              <span className="font-medium text-brand-muted">(optional)</span>
            </legend>
            <p className="mt-1 text-xs leading-relaxed text-brand-muted">
              Choose any that apply, up to four.
            </p>
            <div className="mt-3.5 flex flex-wrap gap-2">
              {feedbackReasonsForOutcome(outcome).map((reason) => {
                const checked = reasonCodes.includes(reason.code);
                return (
                  <label
                    key={reason.code}
                    className={cn(
                      "touch-target inline-flex cursor-pointer items-center rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors duration-150 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/40",
                      checked
                        ? "border-brand-navy bg-brand-sky-soft text-brand-navy"
                        : "border-brand-navy/15 bg-brand-cream/35 text-brand-muted hover:border-brand-navy/30 hover:text-brand-navy",
                    )}
                  >
                    <input
                      type="checkbox"
                      value={reason.code}
                      checked={checked}
                      onChange={(event) =>
                        toggleReason(reason.code, event.target.checked)
                      }
                      disabled={pending}
                      className="sr-only"
                    />
                    {reason.label}
                  </label>
                );
              })}
            </div>
            {reasonsError ? (
              <p
                id={REASONS_ERROR_ID}
                role="alert"
                className="mt-2 text-sm font-medium text-destructive"
              >
                {reasonsError}
              </p>
            ) : null}
          </fieldset>

          <FormField
            id={commentId}
            label="Anything else you want to add?"
            error={commentError}
            hint="Optional. Only you and the admin team can read this comment."
          >
            {(fieldProps) => (
              <Textarea
                {...fieldProps}
                value={comment}
                onChange={(event) => {
                  setComment(event.target.value);
                  if (commentError) setCommentError(undefined);
                }}
                disabled={pending}
                rows={4}
                maxLength={FEEDBACK_COMMENT_MAX_LENGTH}
                placeholder="Share what worked, or what would help next."
                className={cn(fieldTextareaClass, "min-h-28")}
              />
            )}
          </FormField>

          {outcome !== "solved" ? (
            <div className="rounded-2xl border border-brand-navy/12 bg-brand-sky-soft/35 p-4 sm:p-5">
              {followUpLocked ? (
                <div className="flex items-start gap-3">
                  <MessageSquareText
                    className="mt-0.5 size-4 shrink-0 text-brand-blue-ink"
                    aria-hidden="true"
                  />
                  <div className="text-sm leading-relaxed text-brand-muted">
                    <p className="font-bold text-brand-navy">
                      An admin is already handling your follow-up.
                    </p>
                    <p className="mt-1">
                      Changing your answer won’t close the follow-up request.
                    </p>
                  </div>
                </div>
              ) : (
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={followUpRequested}
                    onChange={(event) => {
                      setFollowUpRequested(event.target.checked);
                      setFollowUpError(undefined);
                    }}
                    disabled={pending}
                    className="mt-0.5 size-5 shrink-0 accent-brand-navy"
                  />
                  <span className="text-sm leading-relaxed">
                    <span className="block font-bold text-brand-navy">
                      I’d like an admin to help me with this
                    </span>
                    <span className="mt-1 block text-brand-muted">
                      We’ll reply to {studentEmail ?? "your account email"}. This
                      goes to the admin team, not your tutor.
                    </span>
                  </span>
                </label>
              )}
              {followUpError ? (
                <p role="alert" className="mt-2 text-sm font-medium text-destructive">
                  {followUpError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {submitError ? (
        <p
          role="alert"
          className="mt-6 rounded-2xl bg-destructive/8 px-4 py-3 text-sm font-medium leading-relaxed text-destructive"
        >
          {submitError}
        </p>
      ) : null}

      <div className="mt-7 flex flex-col gap-3 border-t border-brand-line/70 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-brand-muted">
          {editing
            ? "You can edit this for 7 days after your first submission."
            : "You can edit your answer for 7 days after sending it."}
        </p>
        <Button type="submit" size="lg" disabled={pending} className="sm:min-w-40">
          {pending ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {editing ? "Saving…" : "Sending…"}
            </>
          ) : editing ? (
            "Save changes"
          ) : (
            "Send feedback"
          )}
        </Button>
      </div>
    </form>
  );
}
