"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2, UserRound } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { feedbackCaseActionRequest } from "@/lib/feedback/client";
import type { RevealedStudent } from "@/lib/feedback/types";

export function StudentIdentityCard({
  feedbackId,
  initial,
}: {
  feedbackId: string;
  initial: {
    hidden: boolean;
    display_name: string | null;
    email: string | null;
  };
}) {
  const router = useRouter();
  const [revealed, setRevealed] = useState<RevealedStudent | null>(
    initial.hidden
      ? null
      : {
          feedback_id: feedbackId,
          display_name: initial.display_name ?? "Student",
          email: initial.email,
        },
  );
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const visible = !initial.hidden || revealed !== null;

  async function reveal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setError("Give a short reason for revealing the student.");
      return;
    }
    setError(null);
    setPending(true);
    const result = await feedbackCaseActionRequest<RevealedStudent>(feedbackId, {
      action: "reveal",
      reason: trimmed,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setRevealed(result.data);
    setReason("");
    toast.success("Student identity revealed and recorded in the audit log.");
    router.refresh();
  }

  return (
    <section className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_20px_50px_-42px_rgba(12,49,102,0.35)]">
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 items-center justify-center rounded-xl bg-brand-sky-soft text-brand-blue-ink">
          {visible ? (
            <UserRound className="size-4" aria-hidden="true" />
          ) : (
            <EyeOff className="size-4" aria-hidden="true" />
          )}
        </span>
        <h2 className="text-base font-extrabold tracking-[-0.015em] text-brand-navy">
          Student
        </h2>
      </div>

      {visible && revealed ? (
        <div className="mt-4">
          <p className="text-sm font-bold text-brand-navy">{revealed.display_name}</p>
          {revealed.email ? (
            <p className="mt-0.5 text-sm break-all text-brand-muted">{revealed.email}</p>
          ) : (
            <p className="mt-0.5 text-sm text-brand-muted">No email on file</p>
          )}
          <p className="mt-3 flex items-start gap-2 rounded-2xl bg-brand-sand/55 px-3 py-2.5 text-xs leading-relaxed text-brand-muted">
            <Eye className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {initial.hidden
              ? "You revealed this identity. The reveal and your reason are in the audit log."
              : "The student asked for follow-up, so their identity is visible for this case."}
          </p>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-sm font-bold text-brand-navy">Student (hidden)</p>
          <p className="mt-1 text-xs leading-relaxed text-brand-muted">
            Identity stays hidden unless the student asked for follow-up or you
            reveal it with a reason. Reveals are recorded in the audit log.
          </p>
          <form onSubmit={reveal} className="mt-4 space-y-2.5" noValidate>
            <label
              htmlFor={`reveal-reason-${feedbackId}`}
              className="block text-xs font-semibold text-brand-navy"
            >
              Reason for revealing
            </label>
            <Input
              id={`reveal-reason-${feedbackId}`}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Student asked for help by email"
              maxLength={300}
              disabled={pending}
              aria-invalid={Boolean(error)}
              className="h-10 border-brand-navy/15 bg-brand-cream/35 text-sm"
            />
            {error ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {error}
              </p>
            ) : null}
            <Button
              type="submit"
              variant="outline"
              size="sm"
              disabled={pending}
              className="border-brand-navy/15"
            >
              {pending ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  Revealing…
                </>
              ) : (
                <>
                  <Eye className="size-3.5" aria-hidden="true" />
                  Reveal student
                </>
              )}
            </Button>
          </form>
        </div>
      )}
    </section>
  );
}
