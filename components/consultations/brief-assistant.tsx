"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  Loader2,
  Plus,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { ExternalLink } from "@/components/ui/external-link";
import {
  streamBriefFeedback,
  submitAssistantFeedbackRequest,
} from "@/lib/assistant/client";
import type {
  BriefFeedback,
  ChecklistItem,
  Citation,
  FeedbackRating,
} from "@/lib/assistant/types";
import { MIN_BRIEF_LENGTH } from "@/lib/assistant/validation";
import { cn } from "@/lib/utils";

const PANEL_ID = "brief-assistant-panel";
const PANEL_HEADING_ID = "brief-assistant-heading";
const TRIGGER_HINT_ID = "brief-assistant-trigger-hint";

function formatReviewedDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Renders plain text and turns `[n]` markers into links to the server-resolved
 * official sources. Unknown numbers stay as plain text; no model-supplied URL
 * is ever rendered.
 */
function TextWithCitations({
  text,
  citations,
}: {
  text: string;
  citations: Citation[];
}) {
  const parts = text.split(/(\[\d+\])/g);

  return (
    <>
      {parts.map((part, index) => {
        const match = /^\[(\d+)\]$/.exec(part);
        if (!match) return <span key={index}>{part}</span>;

        const number = Number(match[1]);
        const citation = citations.find((item) => item.number === number);
        if (!citation) return <span key={index}>{part}</span>;

        return (
          <a
            key={index}
            href={citation.url}
            title={citation.title}
            aria-label={`Source ${number}: ${citation.title}`}
            className="mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-sky-soft px-1.5 align-baseline text-[0.68rem] font-bold text-brand-blue-ink no-underline transition-colors hover:bg-brand-sky hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            [{number}]
          </a>
        );
      })}
    </>
  );
}

export function BriefAssistant({
  brief,
  onApplyDraft,
}: {
  brief: string;
  onApplyDraft: (draft: string) => void;
}) {
  const router = useRouter();
  const [isChecking, setIsChecking] = useState(false);
  const [checkedBrief, setCheckedBrief] = useState<string | null>(null);
  const [citations, setCitations] = useState<Citation[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [streamedSummary, setStreamedSummary] = useState("");
  const [result, setResult] = useState<BriefFeedback | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [appliedDraft, setAppliedDraft] = useState<string | null>(null);
  const [feedbackState, setFeedbackState] = useState<
    "idle" | "sending" | "sent"
  >("idle");
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const feedbackTokenRef = useRef(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const trimmedBrief = brief.trim();
  const hasFreshCheck = checkedBrief !== null && checkedBrief !== "";
  const isStale = hasFreshCheck && trimmedBrief !== checkedBrief && !isChecking;
  const hasPanelContent =
    isChecking ||
    result !== null ||
    checklist.length > 0 ||
    citations.length > 0;
  const showAiSection =
    result?.mode === "ai" || (isChecking && checkedBrief !== null);
  const displayedSummary =
    result?.mode === "ai" ? (result.summary ?? "") : streamedSummary;
  const isStreamingSummary =
    isChecking && !result && displayedSummary.length > 0;
  const draftReason = result?.draftReason ?? null;

  function resetFeedback() {
    feedbackTokenRef.current += 1;
    setFeedbackState("idle");
    setFeedbackMessage(null);
  }

  async function runCheck(trimmed: string) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsChecking(true);
    setCheckedBrief(trimmed);
    setCitations([]);
    setChecklist([]);
    setStreamedSummary("");
    setResult(null);
    setErrorMessage(null);
    setAppliedDraft(null);
    resetFeedback();

    const outcome = await streamBriefFeedback(
      trimmed,
      {
        onContext: (nextCitations, nextChecklist) => {
          if (abortRef.current !== controller) return;
          setCitations(nextCitations);
          setChecklist(nextChecklist);
        },
        onDelta: (text) => {
          if (abortRef.current !== controller) return;
          setStreamedSummary((previous) => previous + text);
        },
      },
      controller.signal,
    );

    if (abortRef.current !== controller) return;
    abortRef.current = null;
    setIsChecking(false);

    if (outcome.ok) {
      setCitations(outcome.result.citations);
      setChecklist(outcome.result.checklist);
      setResult(outcome.result);
      return;
    }

    if (outcome.aborted) return;
    if (outcome.code === "unauthenticated") {
      router.push("/login");
      return;
    }
    setErrorMessage(outcome.message);
  }

  function handleCheck() {
    if (isChecking) return;

    if (trimmedBrief.length < MIN_BRIEF_LENGTH) {
      abortRef.current?.abort();
      abortRef.current = null;
      setIsChecking(false);
      setCheckedBrief(null);
      setCitations([]);
      setChecklist([]);
      setStreamedSummary("");
      setResult(null);
      setAppliedDraft(null);
      resetFeedback();
      setErrorMessage("Write a few words about what you need help with first.");
      return;
    }

    void runCheck(trimmedBrief);
  }

  function handleApplyDraft(draft: string) {
    onApplyDraft(draft);
    setAppliedDraft(draft);
    // The check already describes this wording, so it is not stale.
    setCheckedBrief(draft.trim());
  }

  async function handleFeedback(rating: FeedbackRating) {
    if (!result || feedbackState === "sending") return;
    const token = feedbackTokenRef.current;
    setFeedbackState("sending");
    setFeedbackMessage(null);

    const response = await submitAssistantFeedbackRequest({
      rating,
      mode: result.mode,
      citationSlugs: result.citations.map((citation) => citation.slug),
    });

    if (feedbackTokenRef.current !== token) return;
    if (response.ok) {
      setFeedbackState("sent");
      return;
    }
    setFeedbackState("idle");
    setFeedbackMessage(response.message ?? "Could not send feedback. Try again.");
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p
          id={TRIGGER_HINT_ID}
          className="text-xs leading-relaxed text-brand-muted"
        >
          Optional: get quick feedback and official sources before you book.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleCheck}
          disabled={isChecking}
          aria-describedby={TRIGGER_HINT_ID}
          aria-controls={hasPanelContent ? PANEL_ID : undefined}
          className="border-brand-navy/15 bg-white"
        >
          {isChecking ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles aria-hidden="true" />
          )}
          {isChecking
            ? "Checking…"
            : hasFreshCheck || result !== null
              ? "Check again"
              : "Check my brief"}
        </Button>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm leading-snug font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {hasPanelContent ? (
        <section
          id={PANEL_ID}
          aria-labelledby={PANEL_HEADING_ID}
          aria-busy={isChecking}
          className="space-y-5 rounded-2xl border border-brand-line/85 bg-brand-cream/60 p-4 sm:p-5"
        >
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-brand-sky-soft text-brand-blue-ink"
            >
              <Sparkles className="size-4" />
            </span>
            <h3
              id={PANEL_HEADING_ID}
              className="text-sm font-extrabold tracking-[-0.01em] text-brand-navy"
            >
              Brief check
            </h3>
          </div>

          <p role="status" className="sr-only">
            {isChecking
              ? "Checking your brief."
              : result
                ? "Brief check ready."
                : ""}
          </p>

          {isStale ? (
            <p className="rounded-xl bg-brand-sand/80 px-3 py-2 text-xs leading-relaxed text-brand-navy">
              You&apos;ve edited your brief since this check. Choose{" "}
              <span className="font-semibold">Check again</span> for feedback on
              the new version.
            </p>
          ) : null}

          {showAiSection ? (
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-brand-navy">
                What we understood
              </h4>
              {displayedSummary ? (
                <p className="text-sm leading-relaxed text-brand-navy">
                  <TextWithCitations
                    text={displayedSummary}
                    citations={citations}
                  />
                  {isStreamingSummary ? (
                    <span
                      aria-hidden="true"
                      className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-full bg-brand-blue align-middle"
                    />
                  ) : null}
                </p>
              ) : isChecking ? (
                <p className="text-sm text-brand-muted">Reading your brief…</p>
              ) : null}

              {result && result.suggestions.length > 0 ? (
                <div>
                  <h4 className="text-sm font-bold text-brand-navy">
                    Suggestions
                  </h4>
                  <ul className="mt-1.5 space-y-1.5">
                    {result.suggestions.map((suggestion, index) => (
                      <li
                        key={index}
                        className="flex gap-2.5 text-sm leading-relaxed text-brand-navy"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-blue"
                        />
                        <span>{suggestion}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {result && result.clarifyingQuestions.length > 0 ? (
                <div>
                  <h4 className="text-sm font-bold text-brand-navy">
                    Helpful to mention
                  </h4>
                  <ul className="mt-1.5 space-y-1.5">
                    {result.clarifyingQuestions.map((question, index) => (
                      <li
                        key={index}
                        className="flex gap-2.5 text-sm leading-relaxed text-brand-navy"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-blue/45"
                        />
                        <span>{question}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          {result?.mode === "fallback" ? (
            <p className="text-sm leading-relaxed text-brand-navy">
              {citations.length > 0
                ? "AI suggestions aren't available right now. Use the checklist and official sources below to strengthen your brief."
                : "AI suggestions aren't available right now. Use the checklist below to strengthen your brief."}
            </p>
          ) : null}

          {checklist.length > 0 ? (
            <div>
              <h4 className="text-sm font-bold text-brand-navy">
                Make your brief stronger
              </h4>
              <ul className="mt-2 space-y-2.5">
                {checklist.map((item) => (
                  <li key={item.id} className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
                        item.status === "good"
                          ? "bg-brand-lime text-brand-navy"
                          : "bg-white text-brand-blue-ink ring-1 ring-brand-line",
                      )}
                    >
                      {item.status === "good" ? (
                        <Check className="size-3" strokeWidth={3} />
                      ) : (
                        <Plus className="size-3" strokeWidth={2.6} />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm leading-snug font-medium text-brand-navy">
                        <span className="sr-only">
                          {item.status === "good" ? "Done: " : "To add: "}
                        </span>
                        {item.label}
                      </p>
                      {item.hint ? (
                        <p className="mt-0.5 text-xs leading-relaxed text-brand-muted">
                          {item.hint}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {draftReason ? (
            <div className="space-y-3 rounded-2xl border border-brand-blue/20 bg-brand-sky-soft/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-brand-navy">
                  Suggested wording
                </h4>
                {appliedDraft === draftReason ? (
                  <span
                    role="status"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-brand-navy ring-1 ring-brand-line"
                  >
                    <Check className="size-3.5" aria-hidden="true" />
                    Added to your brief
                  </span>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleApplyDraft(draftReason)}
                    className="bg-white text-brand-navy ring-1 ring-brand-navy/10 hover:bg-white/80"
                  >
                    Use this wording
                  </Button>
                )}
              </div>
              <p className="text-sm leading-relaxed whitespace-pre-line text-brand-navy">
                {draftReason}
              </p>
              {appliedDraft === draftReason ? (
                <p className="text-xs leading-relaxed text-brand-muted">
                  You can keep editing it in the reason field above.
                </p>
              ) : null}
            </div>
          ) : null}

          {citations.length > 0 ? (
            <div>
              <h4 className="text-sm font-bold text-brand-navy">
                Official sources
              </h4>
              <ul className="mt-2.5 space-y-2.5">
                {citations.map((citation) => (
                  <li
                    key={citation.slug}
                    className="rounded-2xl bg-white/85 p-3 ring-1 ring-brand-line/80"
                  >
                    <ExternalLink
                      href={citation.url}
                      className="items-start text-sm leading-snug font-semibold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 hover:decoration-brand-blue-ink"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-sky-soft text-[0.65rem] font-bold text-brand-navy no-underline"
                      >
                        {citation.number}
                      </span>
                      <span>{citation.title}</span>
                    </ExternalLink>
                    <p className="mt-1 pl-7 text-xs leading-relaxed text-brand-muted">
                      {citation.source} · {citation.topic} · Reviewed{" "}
                      {formatReviewedDate(citation.lastReviewedAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : result && !isChecking ? (
            <p className="text-xs leading-relaxed text-brand-muted">
              No matching official sources for this brief yet.
            </p>
          ) : null}

          {result ? (
            <div className="space-y-2 border-t border-brand-line/70 pt-4">
              {feedbackState === "sent" ? (
                <p
                  role="status"
                  className="text-xs font-medium text-brand-muted"
                >
                  Thanks — your feedback helps improve this tool.
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    id="brief-assistant-feedback-prompt"
                    className="text-xs font-medium text-brand-muted"
                  >
                    {feedbackState === "sending"
                      ? "Sending feedback…"
                      : "Was this check helpful?"}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="This check was helpful"
                      aria-describedby="brief-assistant-feedback-prompt"
                      disabled={feedbackState === "sending"}
                      onClick={() => {
                        void handleFeedback("up");
                      }}
                      className="text-brand-navy hover:bg-white"
                    >
                      <ThumbsUp aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="This check was not helpful"
                      aria-describedby="brief-assistant-feedback-prompt"
                      disabled={feedbackState === "sending"}
                      onClick={() => {
                        void handleFeedback("down");
                      }}
                      className="text-brand-navy hover:bg-white"
                    >
                      <ThumbsDown aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
              {feedbackMessage ? (
                <p
                  role="alert"
                  className="text-xs font-medium text-destructive"
                >
                  {feedbackMessage}
                </p>
              ) : null}
            </div>
          ) : null}

          <p className="text-[0.7rem] leading-relaxed text-brand-muted">
            AI suggestions can be wrong. Check the linked official sources or
            ask your tutor.
          </p>
        </section>
      ) : null}
    </div>
  );
}
