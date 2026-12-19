"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { reassignConsultationRequest } from "@/lib/operations/client";
import type {
  CoverQueueItem,
  ReassignmentCandidate,
} from "@/lib/operations/types";

const REASON_LABELS: Record<string, string> = {
  tutor_leave: "Tutor leave",
  tutor_request: "Tutor request",
  admin: "Admin / deactivation",
};

export function CoverQueueManager({
  items,
}: {
  items: Array<{ item: CoverQueueItem; candidates: ReassignmentCandidate[] }>;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);

  async function assign(consultationId: string) {
    if (pending) return;
    const tutorId = selected[consultationId];
    if (!tutorId) {
      toast.error("Choose an eligible tutor first.");
      return;
    }
    setPending(consultationId);
    const result = await reassignConsultationRequest(consultationId, {
      tutorId,
      reason: reasons[consultationId]?.trim() || undefined,
    });
    setPending(null);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") router.push("/login");
      return;
    }
    toast.success("Cover assigned. Everyone has been notified.");
    router.refresh();
  }

  if (items.length === 0) {
    return (
      <div className="rounded-[1.9rem] border border-dashed border-brand-navy/20 bg-white/70 px-6 py-12 text-center">
        <h2 className="text-lg font-extrabold text-brand-navy">No open cover requests</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-brand-muted">
          Leave approvals, tutor requests and deactivated tutors will appear
          here when upcoming consultations need a replacement.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {items.map(({ item, candidates }) => {
        const eligible = candidates.filter((candidate) => candidate.eligible);
        const unavailable = candidates.filter((candidate) => !candidate.eligible);
        return (
          <article
            key={item.handoff_id}
            className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_20px_50px_-42px_rgba(12,49,102,0.3)] sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold tracking-wide text-brand-muted uppercase">
                  {REASON_LABELS[item.reason] ?? item.reason}
                </p>
                <h2 className="mt-1 text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
                  {item.student_name}
                </h2>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold text-brand-navy">
                  <LocalDateTime iso={item.scheduled_at} timeZone={item.time_zone} />
                  <span className="rounded-full bg-brand-sand px-2 py-0.5 text-xs font-semibold text-brand-muted">
                    {item.duration_minutes} min
                  </span>
                  <span className="rounded-full bg-brand-sky-soft px-2 py-0.5 text-xs font-semibold text-brand-navy">
                    Current: {item.assigned_tutor_name}
                  </span>
                </p>
                {item.note ? (
                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-brand-muted">
                    Note: {item.note}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-4 grid gap-3 border-t border-brand-line/70 pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <div>
                <Label
                  htmlFor={`cover-tutor-${item.consultation_id}`}
                  className="text-xs font-semibold text-brand-muted"
                >
                  Eligible replacement tutor
                </Label>
                <select
                  id={`cover-tutor-${item.consultation_id}`}
                  value={selected[item.consultation_id] ?? ""}
                  onChange={(event) =>
                    setSelected((current) => ({
                      ...current,
                      [item.consultation_id]: event.target.value,
                    }))
                  }
                  disabled={pending !== null || eligible.length === 0}
                  className="mt-1 h-11 w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy"
                >
                  <option value="">
                    {eligible.length === 0 ? "No eligible tutors" : "Choose a tutor"}
                  </option>
                  {eligible.map((candidate) => (
                    <option key={candidate.tutor_id} value={candidate.tutor_id}>
                      {candidate.display_name}
                    </option>
                  ))}
                </select>
                {unavailable.length > 0 ? (
                  <p className="mt-1 text-[0.7rem] leading-snug text-brand-muted">
                    Unavailable:{" "}
                    {unavailable
                      .map(
                        (candidate) =>
                          `${candidate.display_name} (${candidate.unavailable_reason ?? "unavailable"})`,
                      )
                      .join(", ")}
                  </p>
                ) : null}
              </div>
              <div>
                <Label
                  htmlFor={`cover-reason-${item.consultation_id}`}
                  className="text-xs font-semibold text-brand-muted"
                >
                  Audit reason (optional)
                </Label>
                <Textarea
                  id={`cover-reason-${item.consultation_id}`}
                  rows={1}
                  maxLength={500}
                  value={reasons[item.consultation_id] ?? ""}
                  onChange={(event) =>
                    setReasons((current) => ({
                      ...current,
                      [item.consultation_id]: event.target.value,
                    }))
                  }
                  disabled={pending !== null}
                  className="mt-1 min-h-11"
                />
              </div>
              <Button
                type="button"
                disabled={pending !== null || eligible.length === 0}
                onClick={() => void assign(item.consultation_id)}
              >
                {pending === item.consultation_id ? "Assigning…" : "Assign cover"}
              </Button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
