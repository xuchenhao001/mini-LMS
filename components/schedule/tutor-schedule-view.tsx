"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Check, FileText, Send, X } from "lucide-react";
import { toast } from "sonner";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { StatusBadge } from "@/components/consultations/status-badge";
import { ScheduleCalendar } from "@/components/schedule/schedule-calendar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { tutorConsultationActionRequest } from "@/lib/operations/client";
import type {
  AvailabilityRule,
  ScheduleConsultation,
  ScheduleTimeOff,
} from "@/lib/operations/types";
import type { CalendarRange, CalendarView } from "@/lib/scheduling/calendar";

type PendingAction = "outcome" | "cover" | "note" | null;

export function TutorScheduleView({
  view,
  date,
  today,
  range,
  basePath,
  timeZone,
  consultations,
  timeOff,
  availability,
}: {
  view: CalendarView;
  date: string;
  today: string;
  range: CalendarRange;
  basePath: string;
  timeZone: string;
  consultations: ScheduleConsultation[];
  timeOff: ScheduleTimeOff[];
  availability: AvailabilityRule[];
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction>(null);
  const [confirmStatus, setConfirmStatus] = useState<
    "completed" | "no_show" | "cancelled" | null
  >(null);
  const [coverNote, setCoverNote] = useState("");
  const [noteBody, setNoteBody] = useState("");

  const selected = consultations.find((row) => row.id === selectedId) ?? null;

  function closeDialog() {
    if (pending) return;
    setSelectedId(null);
    setConfirmStatus(null);
    setCoverNote("");
    setNoteBody("");
  }

  async function submitOutcome(status: "completed" | "no_show" | "cancelled") {
    if (!selected || pending) return;
    setPending("outcome");
    const result = await tutorConsultationActionRequest(selected.id, {
      action: "outcome",
      status,
    });
    setPending(null);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") router.push("/login");
      return;
    }
    toast.success(
      status === "completed"
        ? "Consultation marked completed."
        : status === "no_show"
          ? "No-show recorded."
          : "Consultation cancelled.",
    );
    setConfirmStatus(null);
    setSelectedId(null);
    router.refresh();
  }

  async function submitCover() {
    if (!selected || pending) return;
    setPending("cover");
    const result = await tutorConsultationActionRequest(selected.id, {
      action: "request_cover",
      note: coverNote.trim() || undefined,
    });
    setPending(null);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") router.push("/login");
      return;
    }
    toast.success("Cover requested. Operations have been notified.");
    setCoverNote("");
    setSelectedId(null);
    router.refresh();
  }

  async function submitNote() {
    if (!selected || pending) return;
    const body = noteBody.trim();
    if (!body) {
      toast.error("Write a note first.");
      return;
    }
    setPending("note");
    const result = await tutorConsultationActionRequest(selected.id, {
      action: "add_note",
      body,
    });
    setPending(null);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") router.push("/login");
      return;
    }
    toast.success("Private note saved.");
    setNoteBody("");
    router.refresh();
  }

  return (
    <>
      <ScheduleCalendar
        view={view}
        date={date}
        today={today}
        range={range}
        basePath={basePath}
        timeZone={timeZone}
        consultations={consultations}
        timeOff={timeOff}
        availability={availability}
        onSelectConsultation={(consultation) => {
          setConfirmStatus(null);
          setCoverNote("");
          setNoteBody("");
          setSelectedId(consultation.id);
        }}
      />

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden rounded-[1.75rem] bg-white p-0 ring-brand-navy/10 sm:max-w-xl">
          {selected ? (
            <div data-dialog-scroll className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
              <DialogHeader className="gap-2 text-left">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <DialogTitle className="text-xl font-extrabold tracking-[-0.02em] text-brand-navy">
                    {selected.student_name}
                  </DialogTitle>
                  <StatusBadge status={selected.status} />
                </div>
                <DialogDescription className="space-y-2 text-sm leading-relaxed text-brand-muted">
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-brand-navy">
                    <LocalDateTime
                      iso={selected.scheduled_at}
                      timeZone={selected.time_zone}
                    />
                    <span className="rounded-full bg-brand-sand px-2 py-0.5 text-xs font-semibold text-brand-muted">
                      {selected.duration_minutes} min
                    </span>
                  </span>
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-2xl bg-brand-cream/70 px-4 py-3 text-sm leading-relaxed text-brand-navy">
                <p className="text-xs font-bold tracking-wide text-brand-muted uppercase">
                  Consultation brief
                </p>
                <p className="mt-1 whitespace-pre-wrap">{selected.reason}</p>
              </div>

              {selected.status === "scheduled" ? (
                <div className="space-y-3">
                  {selected.has_open_handoff ? (
                    <div className="rounded-2xl bg-amber-50 px-3.5 py-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">
                      Cover request open — operations have been notified.
                    </div>
                  ) : null}

                  {confirmStatus ? (
                    <div className="space-y-3 rounded-2xl border border-brand-line bg-brand-cream/60 p-4">
                      <p className="text-sm font-semibold text-brand-navy">
                        {confirmStatus === "completed"
                          ? "Mark this consultation as completed?"
                          : confirmStatus === "no_show"
                            ? "Record this consultation as a no-show?"
                            : "Cancel this consultation?"}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={confirmStatus === "cancelled" ? "destructive" : "default"}
                          disabled={pending !== null}
                          onClick={() => void submitOutcome(confirmStatus)}
                        >
                          {pending === "outcome" ? "Saving…" : "Confirm"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pending !== null}
                          onClick={() => setConfirmStatus(null)}
                          className="border-brand-navy/15 bg-white"
                        >
                          Back
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setConfirmStatus("completed")}
                        disabled={pending !== null}
                      >
                        <Check className="size-4" aria-hidden="true" />
                        Mark completed
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmStatus("no_show")}
                        disabled={pending !== null}
                        className="border-brand-navy/15 bg-white"
                      >
                        No show
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmStatus("cancelled")}
                        disabled={pending !== null}
                        className="text-destructive hover:bg-destructive/10"
                      >
                        <X className="size-4" aria-hidden="true" />
                        Cancel session
                      </Button>
                      <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="text-brand-blue-ink hover:bg-brand-sky-soft"
                      >
                        <a href={`/api/consultations/${selected.id}/ics`} download>
                          <CalendarPlus className="size-4" aria-hidden="true" />
                          Add to calendar
                        </a>
                      </Button>
                    </div>
                  )}

                  {selected.has_open_handoff ? null : (
                    <div className="rounded-2xl border border-brand-line/80 p-3.5">
                      <label
                        htmlFor={`cover-note-${selected.id}`}
                        className="text-sm font-bold text-brand-navy"
                      >
                        Request cover for this session
                      </label>
                      <p className="mt-1 text-xs text-brand-muted">
                        Operations will find another available tutor and notify you and the student.
                      </p>
                      <Textarea
                        id={`cover-note-${selected.id}`}
                        value={coverNote}
                        onChange={(event) => setCoverNote(event.target.value)}
                        rows={2}
                        maxLength={500}
                        placeholder="Optional note for operations"
                        className="mt-2"
                        disabled={pending !== null}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="mt-2 border-brand-navy/15 bg-white"
                        disabled={pending !== null}
                        onClick={() => void submitCover()}
                      >
                        <Send className="size-4" aria-hidden="true" />
                        {pending === "cover" ? "Sending…" : "Request cover"}
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="rounded-2xl bg-brand-sand/60 px-3.5 py-3 text-sm text-brand-muted">
                  This consultation is closed. Its outcome has been recorded and
                  can no longer be changed.
                </p>
              )}

              <div className="rounded-2xl border border-brand-line/80 p-3.5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-brand-navy">
                  <FileText className="size-4" aria-hidden="true" />
                  Private session notes
                </h3>
                <p className="mt-1 text-xs text-brand-muted">
                  Only you can see your notes. Administrators with audit access can read them if required.
                </p>
                {(selected.notes ?? []).length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {(selected.notes ?? []).map((note) => (
                      <li
                        key={note.id}
                        className="rounded-xl bg-brand-cream/60 px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap text-brand-navy"
                      >
                        {note.body}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <Textarea
                  id={`note-body-${selected.id}`}
                  aria-label="New private note"
                  value={noteBody}
                  onChange={(event) => setNoteBody(event.target.value)}
                  rows={2}
                  maxLength={4000}
                  placeholder="Add a private note about this session"
                  className="mt-3"
                  disabled={pending !== null}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="mt-2 border-brand-navy/15 bg-white"
                  disabled={pending !== null}
                  onClick={() => void submitNote()}
                >
                  {pending === "note" ? "Saving…" : "Save note"}
                </Button>
              </div>

              <DialogFooter className="mx-0 mb-0 mt-1 rounded-none border-0 bg-transparent p-0 sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeDialog}
                  disabled={pending !== null}
                  className="border-brand-navy/15 bg-white"
                >
                  Close
                </Button>
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
