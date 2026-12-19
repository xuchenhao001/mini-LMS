"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { DateTimeFields } from "@/components/schedule/date-time-fields";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import {
  adminCreateLeaveRequest,
  reviewLeaveRequest,
} from "@/lib/operations/client";
import type { LeaveRequestRow, TutorSummary } from "@/lib/operations/types";
import {
  addCalendarDays,
  dateAndTimeToInstant,
} from "@/lib/scheduling/calendar";
import type { SchedulingPolicy } from "@/lib/scheduling/policy";

const STATUS_STYLES: Record<string, string> = {
  requested: "bg-amber-50 text-amber-800 ring-amber-200",
  approved: "bg-brand-sky-soft text-brand-navy ring-brand-blue/20",
  declined: "bg-brand-sand text-status-cancelled ring-status-cancelled-ring/40",
  cancelled: "bg-brand-sand text-brand-muted ring-brand-line",
};

export function AdminLeaveManager({
  policy,
  leaveRequests,
  tutors,
  today,
}: {
  policy: SchedulingPolicy;
  leaveRequests: LeaveRequestRow[];
  tutors: TutorSummary[];
  today: string;
}) {
  const router = useRouter();
  const [tutorId, setTutorId] = useState("");
  const [start, setStart] = useState({ date: today, time: "09:00" });
  const [end, setEnd] = useState({
    date: addCalendarDays(today, 1),
    time: "17:00",
  });
  const [kind, setKind] = useState<"planned" | "sick" | "other">("sick");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const pendingRequests = leaveRequests.filter((leave) => leave.status === "requested");
  const history = leaveRequests.filter((leave) => leave.status !== "requested");

  async function recordLeave() {
    if (pending) return;
    setError(null);
    if (!tutorId) {
      setError("Choose a tutor.");
      return;
    }
    const startResult = dateAndTimeToInstant(start.date, start.time, policy.timeZone);
    if (!startResult.ok) {
      setError(startResult.message);
      return;
    }
    const endResult = dateAndTimeToInstant(end.date, end.time, policy.timeZone);
    if (!endResult.ok) {
      setError(endResult.message);
      return;
    }
    setPending("create");
    const result = await adminCreateLeaveRequest({
      tutorId,
      startsAt: startResult.iso,
      endsAt: endResult.iso,
      kind,
      note: note.trim() || undefined,
    });
    setPending(null);
    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      setError(result.message);
      return;
    }
    toast.success("Leave recorded. Affected sessions were flagged for cover.");
    setNote("");
    router.refresh();
  }

  async function review(id: string, decision: "approved" | "declined") {
    if (pending) return;
    setPending(id);
    const result = await reviewLeaveRequest(id, decision);
    setPending(null);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") router.push("/login");
      return;
    }
    toast.success(
      decision === "approved"
        ? "Leave approved. Affected sessions are now in the cover queue."
        : "Leave declined.",
    );
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-xl font-extrabold tracking-[-0.025em] text-brand-navy">
          Pending requests
        </h2>
        {pendingRequests.length === 0 ? (
          <div className="rounded-[1.6rem] border border-dashed border-brand-navy/20 bg-white/70 px-5 py-8 text-center text-sm text-brand-muted">
            No pending leave requests.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingRequests.map((leave) => (
              <article
                key={leave.id}
                className="rounded-[1.6rem] border border-brand-line/85 bg-white p-5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-extrabold text-brand-navy">
                      {leave.tutor_name}{" "}
                      <span className="text-sm font-semibold break-all text-brand-muted">
                        · {leave.tutor_email ?? "no email"}
                      </span>
                    </h3>
                    <p className="mt-1 text-sm font-semibold text-brand-navy">
                      <LocalDateTime iso={leave.starts_at} timeZone={policy.timeZone} />{" "}
                      →{" "}
                      <LocalDateTime iso={leave.ends_at} timeZone={policy.timeZone} />
                    </p>
                    <p className="mt-1 text-xs font-semibold text-brand-muted capitalize">
                      {leave.kind} leave
                    </p>
                    {leave.note ? (
                      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-brand-muted">
                        {leave.note}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={pending !== null}
                      onClick={() => void review(leave.id, "approved")}
                    >
                      {pending === leave.id ? "Saving…" : "Approve"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="border-brand-navy/15 bg-white"
                      disabled={pending !== null}
                      onClick={() => void review(leave.id, "declined")}
                    >
                      Decline
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
            Record leave directly
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-brand-muted">
            Use for same-day sick leave or when a tutor cannot submit a request.
            Sessions in the range are flagged for cover immediately.
          </p>
          {error ? (
            <div role="alert" className="mt-4 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive">
              {error}
            </div>
          ) : null}
          <div className="mt-4 space-y-4">
            <FormField id="admin-leave-tutor" label="Tutor">
              {(fieldProps) => (
                <select
                  {...fieldProps}
                  value={tutorId}
                  onChange={(event) => setTutorId(event.target.value)}
                  disabled={pending !== null}
                  className="h-11 w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy"
                >
                  <option value="">Choose a tutor</option>
                  {tutors.map((tutor) => (
                    <option key={tutor.id} value={tutor.id}>
                      {tutor.display_name}
                      {tutor.is_active ? "" : " (inactive)"}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
            <DateTimeFields
              idPrefix="admin-leave-start"
              label="Starts"
              date={start.date}
              time={start.time}
              onChange={setStart}
              disabled={pending !== null}
              timeZone={policy.timeZone}
            />
            <DateTimeFields
              idPrefix="admin-leave-end"
              label="Ends"
              date={end.date}
              time={end.time}
              onChange={setEnd}
              disabled={pending !== null}
              timeZone={policy.timeZone}
            />
            <FormField id="admin-leave-kind" label="Type">
              {(fieldProps) => (
                <select
                  {...fieldProps}
                  value={kind}
                  onChange={(event) =>
                    setKind(event.target.value as "planned" | "sick" | "other")
                  }
                  disabled={pending !== null}
                  className="h-11 w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy"
                >
                  <option value="sick">Sick leave</option>
                  <option value="planned">Planned leave</option>
                  <option value="other">Other</option>
                </select>
              )}
            </FormField>
            <FormField id="admin-leave-note" label="Private note (optional)">
              {(fieldProps) => (
                <Textarea
                  {...fieldProps}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  rows={2}
                  maxLength={500}
                  disabled={pending !== null}
                />
              )}
            </FormField>
            <Button type="button" onClick={() => void recordLeave()} disabled={pending !== null}>
              {pending === "create" ? "Recording…" : "Record approved leave"}
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
            Leave history
          </h2>
          {history.length === 0 ? (
            <div className="rounded-[1.6rem] border border-dashed border-brand-navy/20 bg-white/70 px-5 py-8 text-center text-sm text-brand-muted">
              No reviewed leave yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {history.map((leave) => (
                <article
                  key={leave.id}
                  className="rounded-[1.35rem] border border-brand-line/80 bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-brand-navy">
                      {leave.tutor_name}
                    </p>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold capitalize ring-1 ring-inset ${STATUS_STYLES[leave.status] ?? "bg-brand-sand text-brand-muted ring-brand-line"}`}
                    >
                      {leave.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-semibold text-brand-muted">
                    <LocalDateTime iso={leave.starts_at} timeZone={policy.timeZone} />{" "}
                    →{" "}
                    <LocalDateTime iso={leave.ends_at} timeZone={policy.timeZone} /> ·{" "}
                    {leave.kind}
                  </p>
                  {leave.reviewed_by_email ? (
                    <p className="mt-1 text-xs break-all text-brand-muted">
                      Reviewed by {leave.reviewed_by_email}
                    </p>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
