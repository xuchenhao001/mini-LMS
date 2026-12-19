"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquarePlus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { feedbackCaseActionRequest } from "@/lib/feedback/client";
import { firstError } from "@/lib/feedback/field-errors";
import { FEEDBACK_NOTE_MAX_LENGTH } from "@/lib/feedback/taxonomy";

export function FollowUpNoteForm({ feedbackId }: { feedbackId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmed = body.trim();
    if (!trimmed) {
      setError("Write a note first.");
      return;
    }
    setError(null);
    setPending(true);
    const result = await feedbackCaseActionRequest(feedbackId, {
      action: "add_note",
      body: trimmed,
    });
    setPending(false);
    if (!result.ok) {
      setError(firstError(result.fieldErrors, ["body"]) ?? result.message);
      return;
    }
    setBody("");
    toast.success("Internal note added.");
    router.refresh();
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 space-y-3">
      <label
        htmlFor={`internal-note-${feedbackId}`}
        className="block space-y-1.5 text-xs font-semibold text-brand-navy"
      >
        Add an internal note
        <Textarea
          id={`internal-note-${feedbackId}`}
          value={body}
          onChange={(event) => {
            setBody(event.target.value);
            if (error) setError(null);
          }}
          rows={2}
          maxLength={FEEDBACK_NOTE_MAX_LENGTH}
          disabled={pending}
          placeholder="Only triage staff can see this."
          className="min-h-20 border-brand-navy/15 bg-brand-cream/35 text-sm"
        />
      </label>
      {error ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="outline" size="sm" disabled={pending} className="border-brand-navy/15">
        {pending ? (
          <>
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            Adding…
          </>
        ) : (
          <>
            <MessageSquarePlus className="size-3.5" aria-hidden="true" />
            Add note
          </>
        )}
      </Button>
    </form>
  );
}
