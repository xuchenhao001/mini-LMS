"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, Loader2, UserRound } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { feedbackCaseActionRequest } from "@/lib/feedback/client";
import { firstError } from "@/lib/feedback/field-errors";
import {
  FEEDBACK_RESOLUTION_CODES,
  FOLLOW_UP_RESOLUTION_LABELS,
  FOLLOW_UP_STATUS_LABELS,
  type FeedbackResolutionCode,
  type FollowUpStatus,
} from "@/lib/feedback/taxonomy";
import { cn } from "@/lib/utils";

export function FollowUpActions({
  feedbackId,
  status,
  className,
}: {
  feedbackId: string;
  status: FollowUpStatus;
  className?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resolutionCode, setResolutionCode] = useState<FeedbackResolutionCode | "">("");
  const [resolutionNote, setResolutionNote] = useState("");
  const [closeNote, setCloseNote] = useState("");

  const active = status === "open" || status === "contacted";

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
      setError(firstError(result.fieldErrors, ["note", "resolutionCode"]) ?? result.message);
      return false;
    }
    toast.success(successMessage);
    router.refresh();
    return true;
  }

  async function markContacted() {
    await run("contacted", { action: "contacted" }, "Follow-up marked as contacted.");
  }

  async function assignToMe() {
    await run("claim", { action: "claim" }, "Follow-up assigned to you.");
  }

  async function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!resolutionCode) {
      setError("Choose how this follow-up was resolved.");
      return;
    }
    const ok = await run(
      "resolve",
      {
        action: "resolve",
        resolutionCode,
        note: resolutionNote.trim() || undefined,
      },
      "Follow-up marked resolved.",
    );
    if (ok) {
      setResolutionCode("");
      setResolutionNote("");
    }
  }

  async function close(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const note = closeNote.trim();
    if (note.length < 1) {
      setError("Add a short note before closing.");
      return;
    }
    const ok = await run(
      "close",
      { action: "close", note },
      "Follow-up closed.",
    );
    if (ok) setCloseNote("");
  }

  if (!active) {
    return (
      <p className="text-sm leading-relaxed text-brand-muted">
        This follow-up is {FOLLOW_UP_STATUS_LABELS[status].toLowerCase()}. Its
        history stays visible above. Closed cases cannot be reopened.
      </p>
    );
  }

  return (
    <div className={cn("space-y-5", className)}>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending !== null}
          onClick={() => void assignToMe()}
          className="border-brand-navy/15"
        >
          {pending === "claim" ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <UserRound className="size-3.5" aria-hidden="true" />
          )}
          Assign to me
        </Button>
        {status === "open" ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending !== null}
            onClick={() => void markContacted()}
            className="border-brand-navy/15"
          >
            {pending === "contacted" ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-3.5" aria-hidden="true" />
            )}
            Mark contacted
          </Button>
        ) : null}
      </div>

      <form
        onSubmit={resolve}
        noValidate
        className="space-y-3 rounded-2xl border border-brand-line/80 bg-brand-cream/45 p-4"
      >
        <div>
          <h3 className="text-sm font-extrabold text-brand-navy">
            Resolve this follow-up
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-brand-muted">
            Record what helped so the team can see which next steps work.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5 text-xs font-semibold text-brand-navy">
            Resolution
            <select
              value={resolutionCode}
              onChange={(event) => {
                setResolutionCode(event.target.value as FeedbackResolutionCode | "");
                if (error) setError(null);
              }}
              disabled={pending !== null}
              className="h-10 w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-medium text-brand-navy focus-visible:border-brand-blue focus-visible:outline-none"
            >
              <option value="">Choose one</option>
              {FEEDBACK_RESOLUTION_CODES.map((code) => (
                <option key={code} value={code}>
                  {FOLLOW_UP_RESOLUTION_LABELS[code]}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-brand-navy">
            Note (optional)
            <Input
              value={resolutionNote}
              onChange={(event) => setResolutionNote(event.target.value)}
              maxLength={1000}
              disabled={pending !== null}
              placeholder="What was the outcome?"
              className="h-10 border-brand-navy/15 bg-white text-sm"
            />
          </label>
        </div>
        <Button type="submit" size="sm" disabled={pending !== null}>
          {pending === "resolve" ? (
            <>
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Resolving…
            </>
          ) : (
            "Mark resolved"
          )}
        </Button>
      </form>

      <details className="rounded-2xl border border-brand-line/80 bg-white px-4 py-3">
        <summary className="touch-target flex cursor-pointer items-center text-sm font-bold text-brand-navy">
          Close without resolving
        </summary>
        <form onSubmit={close} noValidate className="mt-3 space-y-3">
          <label
            htmlFor={`close-note-${feedbackId}`}
            className="block space-y-1.5 text-xs font-semibold text-brand-navy"
          >
            Internal note
            <Textarea
              id={`close-note-${feedbackId}`}
              value={closeNote}
              onChange={(event) => {
                setCloseNote(event.target.value);
                if (error) setError(null);
              }}
              rows={2}
              maxLength={1000}
              disabled={pending !== null}
              placeholder="Why is this case closing without a resolution?"
              className="min-h-20 border-brand-navy/15 bg-brand-cream/35 text-sm"
            />
          </label>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={pending !== null}
            className="border-brand-navy/15"
          >
            {pending === "close" ? (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Closing…
              </>
            ) : (
              "Close case"
            )}
          </Button>
        </form>
      </details>

      {error ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-2xl bg-destructive/8 px-3.5 py-3 text-sm font-medium text-destructive"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </div>
  );
}
