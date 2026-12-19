"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, MessageSquareText } from "lucide-react";
import { toast } from "sonner";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { Button } from "@/components/ui/button";
import { dismissFeedbackRequest } from "@/lib/feedback/client";
import type { PendingFeedbackItem } from "@/lib/feedback/types";

export function PendingFeedbackPrompt({
  pending,
}: {
  pending: PendingFeedbackItem[];
}) {
  const router = useRouter();
  const [dismissing, setDismissing] = useState(false);
  const latest = pending[0];
  if (!latest) return null;

  const extraCount = pending.length - 1;

  async function dismiss() {
    if (dismissing) return;
    setDismissing(true);
    const result = await dismissFeedbackRequest(latest.consultation_id);
    setDismissing(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    router.refresh();
  }

  return (
    <section
      aria-labelledby="feedback-prompt-heading"
      className="rounded-[1.6rem] border border-brand-line/85 bg-white p-5 shadow-[0_20px_50px_-42px_rgba(12,49,102,0.35)] sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-sky-soft text-brand-blue-ink">
            <MessageSquareText className="size-5" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-brand-muted">Feedback</p>
            <h2
              id="feedback-prompt-heading"
              className="mt-0.5 text-lg font-extrabold tracking-[-0.02em] text-brand-navy"
            >
              How did your consultation go?
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-brand-muted">
              Consultation with {latest.tutor_name} on{" "}
              <LocalDateTime
                iso={latest.scheduled_at}
                timeZone={latest.time_zone}
                className="font-semibold text-brand-navy"
              />
              . Did it solve your problem? It takes about 30 seconds.
              {extraCount > 0
                ? ` ${extraCount} more ${extraCount === 1 ? "consultation is" : "consultations are"} waiting for feedback.`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
          <Button asChild variant="outline" className="border-brand-navy/15 bg-white">
            <Link href={`/feedback/${latest.consultation_id}`}>
              Give feedback
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void dismiss()}
            disabled={dismissing}
            className="text-brand-muted"
          >
            {dismissing ? (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Dismissing…
              </>
            ) : (
              "Not now"
            )}
          </Button>
        </div>
      </div>
    </section>
  );
}
