"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fieldTextareaClass } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import {
  coverCandidatesRequest,
  reassignConsultationRequest,
} from "@/lib/operations/client";
import type {
  CoverQueueItem,
  ReassignmentCandidate,
} from "@/lib/operations/types";
import {
  addCalendarDays,
  calendarDateForInstant,
} from "@/lib/scheduling/calendar";

const REASON_LABELS: Record<string, string> = {
  tutor_leave: "Tutor leave",
  tutor_request: "Tutor request",
  admin: "Admin / deactivation",
};

type CandidatesState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; candidates: ReassignmentCandidate[] };

function urgencyBucket(
  item: CoverQueueItem,
  today: string,
  timeZone: string,
): string {
  const localDay = calendarDateForInstant(item.scheduled_at, timeZone);
  if (localDay <= today) return "Today";
  if (localDay <= addCalendarDays(today, 6)) return "Next 7 days";
  return "Later";
}

export function CoverQueueManager({
  items,
  today,
  timeZone,
  afterLastHref,
}: {
  items: CoverQueueItem[];
  today: string;
  timeZone: string;
  afterLastHref: string;
}) {
  const router = useRouter();
  const [active, setActive] = useState<CoverQueueItem | null>(null);
  const [candidates, setCandidates] = useState<CandidatesState>({
    status: "loading",
  });
  const [selectedTutor, setSelectedTutor] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const activeIdRef = useRef<string | null>(null);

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

  async function loadCandidates(item: CoverQueueItem) {
    const requestId = item.consultation_id;
    setCandidates({ status: "loading" });
    const result = await coverCandidatesRequest(requestId);
    // Ignore a late response for a request the operator already closed or
    // replaced with another card.
    if (activeIdRef.current !== requestId) return;
    if (result.ok) {
      setCandidates({ status: "ready", candidates: result.data.candidates });
      return;
    }
    if (result.code === "unauthenticated") {
      router.push("/login");
      return;
    }
    setCandidates({ status: "error", message: result.message });
  }

  function openAssign(item: CoverQueueItem) {
    activeIdRef.current = item.consultation_id;
    setActive(item);
    setSelectedTutor("");
    setReason("");
    void loadCandidates(item);
  }

  function closeDialog() {
    if (pending) return;
    activeIdRef.current = null;
    setActive(null);
  }

  async function assign() {
    if (!active || pending) return;
    if (!selectedTutor) {
      toast.error("Choose an eligible tutor first.");
      return;
    }
    setPending(true);
    const result = await reassignConsultationRequest(active.consultation_id, {
      tutorId: selectedTutor,
      reason: reason.trim() || undefined,
    });
    setPending(false);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      if (result.code === "conflict") {
        void loadCandidates(active);
      }
      return;
    }
    toast.success("Cover assigned. Everyone has been notified.");
    activeIdRef.current = null;
    setActive(null);
    if (items.length === 1 && afterLastHref !== "/admin/cover") {
      router.replace(afterLastHref, { scroll: false });
    }
    router.refresh();
  }

  const groups: Array<{ label: string; items: CoverQueueItem[] }> = [];
  for (const item of items) {
    const bucket = urgencyBucket(item, today, timeZone);
    const last = groups[groups.length - 1];
    if (last && last.label === bucket) {
      last.items.push(item);
    } else {
      groups.push({ label: bucket, items: [item] });
    }
  }

  const ready =
    candidates.status === "ready" ? candidates.candidates : [];
  const eligible = ready.filter((candidate) => candidate.eligible);
  const unavailable = ready.filter((candidate) => !candidate.eligible);

  return (
    <>
      <div className="space-y-6">
        {groups.map((group) => (
          <section key={group.label} aria-label={`${group.label} cover requests`} className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xs font-extrabold tracking-[0.12em] text-brand-muted uppercase">
                {group.label}
              </h2>
              <span className="text-xs font-semibold text-brand-muted">
                {group.items.length}{" "}
                {group.items.length === 1 ? "request" : "requests"}
              </span>
            </div>
            <div className="space-y-3">
              {group.items.map((item) => (
                <article
                  key={item.handoff_id}
                  className="rounded-[1.5rem] border border-brand-line/85 bg-white p-4 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)] sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-xs font-bold tracking-wide text-brand-muted uppercase">
                        {REASON_LABELS[item.reason] ?? item.reason}
                      </p>
                      <h3 className="text-base font-extrabold tracking-[-0.015em] text-brand-navy">
                        {item.student_name}
                      </h3>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-relaxed font-semibold text-brand-navy">
                        <LocalDateTime iso={item.scheduled_at} timeZone={timeZone} />
                        <span className="rounded-full bg-brand-sand px-2 py-0.5 text-xs font-semibold text-brand-muted">
                          {item.duration_minutes} min
                        </span>
                        <span className="rounded-full bg-brand-sky-soft px-2 py-0.5 text-xs font-semibold text-brand-navy">
                          Current: {item.assigned_tutor_name}
                        </span>
                      </p>
                      {item.note ? (
                        <p className="max-w-2xl text-sm leading-relaxed text-brand-muted">
                          Note: {item.note}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="w-full sm:w-auto"
                      onClick={() => openAssign(item)}
                    >
                      Assign cover
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>

      <Dialog
        open={Boolean(active)}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-[1.5rem] border border-brand-line bg-white p-0 text-brand-navy ring-brand-navy/10 sm:max-w-xl">
          {active ? (
            <>
              <div className="border-b border-brand-line/70 px-6 py-5 pr-14">
                <DialogHeader className="gap-1.5 text-left">
                  <DialogTitle className="text-lg leading-snug font-extrabold tracking-[-0.02em] text-brand-navy">
                    Assign cover for {active.student_name}
                  </DialogTitle>
                  <DialogDescription className="text-sm leading-relaxed text-brand-muted">
                    <LocalDateTime
                      iso={active.scheduled_at}
                      timeZone={timeZone}
                      className="font-semibold text-brand-navy"
                    />{" "}
                    · {active.duration_minutes} min · currently{" "}
                    {active.assigned_tutor_name}
                  </DialogDescription>
                </DialogHeader>
              </div>

              <div className="max-h-[65vh] space-y-4 overflow-y-auto px-6 py-5">
                {candidates.status === "loading" ? (
                  <p className="flex items-center gap-2 rounded-2xl bg-brand-cream/40 px-4 py-3 text-sm text-brand-muted">
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Checking tutor availability…
                  </p>
                ) : candidates.status === "error" ? (
                  <div
                    role="alert"
                    className="space-y-3 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive"
                  >
                    <p>{candidates.message}</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="border-brand-navy/15 bg-white text-brand-navy"
                      onClick={() => void loadCandidates(active)}
                    >
                      Retry
                    </Button>
                  </div>
                ) : (
                  <>
                    <div>
                      <label
                        htmlFor="cover-dialog-tutor"
                        className="mb-1.5 block text-sm font-bold text-brand-navy"
                      >
                        Eligible replacement tutor
                      </label>
                      <select
                        id="cover-dialog-tutor"
                        value={selectedTutor}
                        onChange={(event) => setSelectedTutor(event.target.value)}
                        disabled={pending || eligible.length === 0}
                        className="h-11 w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy"
                      >
                        <option value="">
                          {eligible.length === 0
                            ? "No eligible tutors"
                            : "Choose a tutor"}
                        </option>
                        {eligible.map((candidate) => (
                          <option key={candidate.tutor_id} value={candidate.tutor_id}>
                            {candidate.display_name}
                          </option>
                        ))}
                      </select>
                      {eligible.length === 0 ? (
                        <p className="mt-1.5 text-xs leading-relaxed text-brand-muted">
                          No active tutor is free for this slot. Check the Team
                          schedule for options or contact the tutors directly.
                        </p>
                      ) : null}
                    </div>

                    {unavailable.length > 0 ? (
                      <details className="rounded-2xl border border-brand-line/75 bg-brand-cream/35 px-4 py-3 text-xs text-brand-muted">
                        <summary className="cursor-pointer font-bold text-brand-navy">
                          {unavailable.length} unavailable{" "}
                          {unavailable.length === 1 ? "tutor" : "tutors"}
                        </summary>
                        <ul className="mt-2 space-y-1.5">
                          {unavailable.map((candidate) => (
                            <li key={candidate.tutor_id}>
                              <span className="font-semibold text-brand-navy">
                                {candidate.display_name}
                              </span>{" "}
                              · {candidate.unavailable_reason ?? "unavailable"}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}

                    <div>
                      <label
                        htmlFor="cover-dialog-reason"
                        className="mb-1.5 block text-sm font-bold text-brand-navy"
                      >
                        Audit reason (optional)
                      </label>
                      <Textarea
                        id="cover-dialog-reason"
                        rows={2}
                        maxLength={500}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                        disabled={pending}
                        placeholder="Shown in the audit log only"
                        className={`${fieldTextareaClass} min-h-20 text-sm`}
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-brand-line/70 bg-brand-cream/40 px-6 py-4 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={closeDialog}
                  className="border-brand-navy/15 bg-white"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    pending ||
                    candidates.status !== "ready" ||
                    eligible.length === 0 ||
                    !selectedTutor
                  }
                  onClick={() => void assign()}
                >
                  {pending ? "Assigning…" : "Assign cover"}
                </Button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
