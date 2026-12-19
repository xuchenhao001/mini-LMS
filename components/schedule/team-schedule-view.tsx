"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserCog } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  reassignConsultationRequest,
  tutorConsultationActionRequest,
} from "@/lib/operations/client";
import {
  TEAM_SCHEDULE_STATUS_FILTERS,
  TEAM_SCHEDULE_STATUS_LABELS,
  type TeamScheduleStatusFilter,
} from "@/lib/operations/labels";
import { filterTeamScheduleConsultations } from "@/lib/operations/team-schedule";
import type {
  ScheduleConsultation,
  ScheduleTimeOff,
  TutorSummary,
} from "@/lib/operations/types";
import type { CalendarRange, CalendarView } from "@/lib/scheduling/calendar";

export function TeamScheduleView({
  view,
  date,
  today,
  range,
  basePath,
  timeZone,
  consultations,
  timeOff,
  tutors,
  tutorFilter,
  statusFilter = "all",
  canReassign = true,
  canRecordOutcome = false,
}: {
  view: CalendarView;
  date: string;
  today: string;
  range: CalendarRange;
  basePath: string;
  timeZone: string;
  consultations: ScheduleConsultation[];
  timeOff: ScheduleTimeOff[];
  tutors: TutorSummary[];
  tutorFilter?: string;
  statusFilter?: TeamScheduleStatusFilter;
  canReassign?: boolean;
  canRecordOutcome?: boolean;
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tutorId, setTutorId] = useState("");
  const [reason, setReason] = useState("");
  const [confirmOutcome, setConfirmOutcome] = useState<
    "completed" | "no_show" | "cancelled" | null
  >(null);
  const [pending, setPending] = useState<"reassign" | "outcome" | null>(null);

  const selected = consultations.find((row) => row.id === selectedId) ?? null;
  const filteredConsultations = filterTeamScheduleConsultations(
    consultations,
    statusFilter,
  );

  function openSession(consultation: ScheduleConsultation) {
    setSelectedId(consultation.id);
    setTutorId("");
    setReason("");
    setConfirmOutcome(null);
  }

  function closeDialog() {
    if (pending) return;
    setSelectedId(null);
    setConfirmOutcome(null);
  }

  async function submitReassign() {
    if (!selected || pending) return;
    if (!tutorId) {
      toast.error("Choose a tutor.");
      return;
    }
    setPending("reassign");
    const result = await reassignConsultationRequest(selected.id, {
      tutorId,
      reason: reason.trim() || undefined,
    });
    setPending(null);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") router.push("/login");
      return;
    }
    toast.success("Consultation reassigned and everyone notified.");
    setSelectedId(null);
    router.refresh();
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
    setConfirmOutcome(null);
    setSelectedId(null);
    router.refresh();
  }

  const eligibleTutors = tutors.filter((tutor) => tutor.is_active);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form method="get" action={basePath} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="view" value={view} />
          <input type="hidden" name="date" value={date} />
          <div>
            <Label htmlFor="team-tutor-filter" className="text-xs font-bold text-brand-navy">
              Filter by tutor
            </Label>
            <select
              id="team-tutor-filter"
              name="tutor"
              defaultValue={tutorFilter ?? ""}
              className="mt-1 h-11 max-w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy sm:h-10"
            >
              <option value="">All tutors (including unassigned)</option>
              {tutors.map((tutor) => (
                <option key={tutor.id} value={tutor.id}>
                  {tutor.display_name}
                  {tutor.is_active ? "" : " (inactive)"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="team-status-filter" className="text-xs font-bold text-brand-navy">
              Status
            </Label>
            <select
              id="team-status-filter"
              name="status"
              defaultValue={statusFilter}
              className="mt-1 h-11 max-w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy sm:h-10"
            >
              {TEAM_SCHEDULE_STATUS_FILTERS.map((value) => (
                <option key={value} value={value}>
                  {TEAM_SCHEDULE_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" size="sm" variant="outline" className="h-11 border-brand-navy/15 bg-white sm:h-10">
            Apply filters
          </Button>
        </form>
        <p className="text-xs font-semibold text-brand-muted">
          {filteredConsultations.length}{" "}
          {filteredConsultations.length === 1 ? "consultation" : "consultations"} in view
          {statusFilter !== "all"
            ? ` · ${TEAM_SCHEDULE_STATUS_LABELS[statusFilter]}`
            : ""}
        </p>
      </div>

      <ScheduleCalendar
        view={view}
        date={date}
        today={today}
        range={range}
        basePath={basePath}
        timeZone={timeZone}
        consultations={filteredConsultations}
        timeOff={timeOff}
        query={{
          tutor: tutorFilter,
          status: statusFilter === "all" ? undefined : statusFilter,
        }}
        onSelectConsultation={openSession}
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
                <DialogDescription className="text-sm leading-relaxed text-brand-muted">
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-brand-navy">
                    <LocalDateTime
                      iso={selected.scheduled_at}
                      timeZone={selected.time_zone}
                    />
                    <span className="rounded-full bg-brand-sand px-2 py-0.5 text-xs font-semibold text-brand-muted">
                      {selected.duration_minutes} min
                    </span>
                    <span className="rounded-full bg-brand-sky-soft px-2 py-0.5 text-xs font-semibold text-brand-navy">
                      {selected.tutor_name ?? "Unassigned"}
                    </span>
                  </span>
                </DialogDescription>
              </DialogHeader>

              {selected.reason ? (
                <div className="rounded-2xl bg-brand-cream/70 px-4 py-3 text-sm leading-relaxed text-brand-navy">
                  <p className="text-xs font-bold tracking-wide text-brand-muted uppercase">
                    Consultation brief
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">{selected.reason}</p>
                </div>
              ) : null}

              {selected.has_open_handoff ? (
                <div className="rounded-2xl bg-amber-50 px-3.5 py-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">
                  Open cover request — assign a replacement tutor below.
                </div>
              ) : null}

              {selected.status === "scheduled" && canReassign ? (
                <div className="space-y-3 rounded-2xl border border-brand-line/80 p-4">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-brand-navy">
                    <UserCog className="size-4" aria-hidden="true" />
                    {selected.assigned_tutor_id
                      ? "Reassign to another tutor"
                      : "Assign a tutor"}
                  </h3>
                  <p className="text-xs text-brand-muted">
                    Only active tutors whose availability covers this time and who are not on leave or already booked will be accepted.
                  </p>
                  <div>
                    <Label htmlFor={`reassign-tutor-${selected.id}`} className="text-xs font-semibold text-brand-muted">
                      Tutor
                    </Label>
                    <select
                      id={`reassign-tutor-${selected.id}`}
                      value={tutorId}
                      onChange={(event) => setTutorId(event.target.value)}
                      disabled={pending !== null}
                      className="mt-1 h-11 w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy"
                    >
                      <option value="">Choose a tutor</option>
                      {eligibleTutors.map((tutor) => (
                        <option key={tutor.id} value={tutor.id}>
                          {tutor.display_name}
                          {tutor.id === selected.assigned_tutor_id ? " (current)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor={`reassign-reason-${selected.id}`} className="text-xs font-semibold text-brand-muted">
                      Reason (optional)
                    </Label>
                    <Textarea
                      id={`reassign-reason-${selected.id}`}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      rows={2}
                      maxLength={500}
                      className="mt-1"
                      disabled={pending !== null}
                      placeholder="Shown in the audit log only"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={pending !== null}
                    onClick={() => void submitReassign()}
                  >
                    {pending === "reassign" ? "Assigning…" : "Confirm assignment"}
                  </Button>
                </div>
              ) : null}

              {selected.status === "scheduled" && canRecordOutcome ? (
                <div className="space-y-3 rounded-2xl border border-brand-line/80 p-4">
                  <div>
                    <h3 className="text-sm font-bold text-brand-navy">
                      Record outcome as administrator
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-brand-muted">
                      Outcomes close the consultation and cannot be changed
                      afterwards. The student and tutor are notified.
                    </p>
                  </div>
                  {confirmOutcome ? (
                    <div className="space-y-3 rounded-2xl border border-brand-line/80 bg-brand-cream/60 p-3.5">
                      <p className="text-sm leading-relaxed font-semibold text-brand-navy">
                        {confirmOutcome === "completed"
                          ? `Mark ${selected.student_name}'s consultation as completed?`
                          : confirmOutcome === "no_show"
                            ? `Record ${selected.student_name} as a no-show?`
                            : `Cancel ${selected.student_name}'s consultation?`}
                      </p>
                      <p className="text-xs leading-relaxed text-brand-muted">
                        {confirmOutcome === "cancelled"
                          ? "Cancellation is terminal. Any open cover request for this session is withdrawn and the student is notified."
                          : confirmOutcome === "no_show"
                            ? "The session is closed as a no-show, kept for history and cannot be reopened."
                            : "The session is closed as completed and the student is invited to give feedback."}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            confirmOutcome === "cancelled"
                              ? "destructive"
                              : "default"
                          }
                          disabled={pending !== null}
                          onClick={() => void submitOutcome(confirmOutcome)}
                        >
                          {pending === "outcome"
                            ? "Saving…"
                            : confirmOutcome === "completed"
                              ? "Confirm completed"
                              : confirmOutcome === "no_show"
                                ? "Confirm no-show"
                                : "Confirm cancellation"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pending !== null}
                          onClick={() => setConfirmOutcome(null)}
                          className="border-brand-navy/15 bg-white"
                        >
                          Back
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ["completed", "Mark completed"],
                          ["no_show", "No show"],
                          ["cancelled", "Cancel session"],
                        ] as const
                      ).map(([status, label]) => (
                        <Button
                          key={status}
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pending !== null}
                          className="border-brand-navy/15 bg-white"
                          onClick={() => setConfirmOutcome(status)}
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}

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
