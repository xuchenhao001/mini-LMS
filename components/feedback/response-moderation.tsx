"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Flag, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { feedbackCaseActionRequest } from "@/lib/feedback/client";
import { firstError } from "@/lib/feedback/field-errors";

export function ResponseModeration({
  feedbackId,
  flagged,
  voided,
}: {
  feedbackId: string;
  flagged: boolean;
  voided: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flagReason, setFlagReason] = useState("");
  const [voidReason, setVoidReason] = useState("");

  async function run(
    key: string,
    input: Parameters<typeof feedbackCaseActionRequest>[1],
    successMessage: string,
  ): Promise<boolean> {
    if (pending) return false;
    setError(null);
    setPending(key);
    const result = await feedbackCaseActionRequest(feedbackId, input);
    setPending(null);
    if (!result.ok) {
      setError(firstError(result.fieldErrors, ["reason"]) ?? result.message);
      return false;
    }
    toast.success(successMessage);
    router.refresh();
    return true;
  }

  if (voided) return null;

  async function flag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmed = flagReason.trim();
    if (trimmed.length < 3) {
      setError("Give a short reason for flagging this response.");
      return;
    }
    if (await run("flag", { action: "flag", reason: trimmed }, "Response flagged for review.")) {
      setFlagReason("");
    }
  }

  async function unflag() {
    await run("unflag", { action: "unflag" }, "Flag removed.");
  }

  async function voidResponse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmed = voidReason.trim();
    if (trimmed.length < 3) {
      setError("Give a short reason for voiding this response.");
      return;
    }
    if (
      await run(
        "void",
        { action: "void", reason: trimmed },
        "Response voided. It is now excluded from analytics and the queue.",
      )
    ) {
      setVoidReason("");
    }
  }

  return (
    <section className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_20px_50px_-42px_rgba(12,49,102,0.35)]">
      <h2 className="text-base font-extrabold tracking-[-0.015em] text-brand-navy">
        Review and moderation
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-brand-muted">
        For conduct or safeguarding concerns, flag the response for review. Use
        void only for test, duplicate or invalid responses.
      </p>

      {flagged ? (
        <div className="mt-4 space-y-3">
          <p className="flex items-center gap-2 text-sm font-bold text-brand-navy">
            <Flag className="size-4 text-status-cancelled" aria-hidden="true" />
            Flagged for review
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending !== null}
            onClick={() => void unflag()}
            className="border-brand-navy/15"
          >
            {pending === "unflag" ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : null}
            Remove flag
          </Button>
        </div>
      ) : (
        <details className="mt-4 rounded-2xl border border-brand-line/80 bg-brand-cream/35 px-4 py-3">
          <summary className="touch-target flex cursor-pointer items-center text-sm font-bold text-brand-navy">
            Flag for review
          </summary>
          <form onSubmit={flag} noValidate className="mt-3 space-y-2.5">
            <label
              htmlFor={`flag-reason-${feedbackId}`}
              className="block text-xs font-semibold text-brand-navy"
            >
              Reason
            </label>
            <Input
              id={`flag-reason-${feedbackId}`}
              value={flagReason}
              onChange={(event) => {
                setFlagReason(event.target.value);
                if (error) setError(null);
              }}
              maxLength={300}
              disabled={pending !== null}
              placeholder="e.g. Needs safeguarding review"
              className="h-10 border-brand-navy/15 bg-white text-sm"
            />
            <Button type="submit" variant="outline" size="sm" disabled={pending !== null} className="border-brand-navy/15">
              {pending === "flag" ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Flag className="size-3.5" aria-hidden="true" />
              )}
              Flag response
            </Button>
          </form>
        </details>
      )}

      <details className="mt-3 rounded-2xl border border-brand-line/80 bg-white px-4 py-3">
        <summary className="touch-target flex cursor-pointer items-center text-sm font-bold text-status-cancelled">
          Void response
        </summary>
        <form onSubmit={voidResponse} noValidate className="mt-3 space-y-2.5">
          <p className="text-xs leading-relaxed text-brand-muted">
            Voiding hides this response from analytics and closes any active
            follow-up. It stays visible here under Voided with the reason.
          </p>
          <label
            htmlFor={`void-reason-${feedbackId}`}
            className="block text-xs font-semibold text-brand-navy"
          >
            Reason
          </label>
          <Input
            id={`void-reason-${feedbackId}`}
            value={voidReason}
            onChange={(event) => {
              setVoidReason(event.target.value);
              if (error) setError(null);
            }}
            maxLength={300}
            disabled={pending !== null}
            placeholder="e.g. Test response"
            className="h-10 border-brand-navy/15 bg-brand-cream/35 text-sm"
          />
          <Button type="submit" variant="destructive" size="sm" disabled={pending !== null}>
            {pending === "void" ? (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Voiding…
              </>
            ) : (
              "Void response"
            )}
          </Button>
        </form>
      </details>

      {error ? (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-2xl bg-destructive/8 px-3.5 py-3 text-sm font-medium text-destructive"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </section>
  );
}
