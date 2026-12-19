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
  cancelLeaveRequest,
  requestLeaveRequest,
} from "@/lib/operations/client";
import {
  LEAVE_STATUS_LABELS,
  LEAVE_STATUS_STYLES,
} from "@/lib/operations/labels";
import type { MyTimeOffRow } from "@/lib/operations/types";
import {
  addCalendarDays,
  dateAndTimeToInstant,
} from "@/lib/scheduling/calendar";
import type { SchedulingPolicy } from "@/lib/scheduling/policy";

export function TutorLeaveManager({
  policy,
  leaves,
  today,
  nowIso,
}: {
  policy: SchedulingPolicy;
  leaves: MyTimeOffRow[];
  today: string;
  nowIso: string;
}) {
  const router = useRouter();
  const [start, setStart] = useState({
    date: today,
    time: "09:00",
  });
  const [end, setEnd] = useState({
    date: addCalendarDays(today, 1),
    time: "17:00",
  });
  const [kind, setKind] = useState<"planned" | "sick" | "other">("planned");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"request" | string | null>(null);

  async function handleRequest() {
    if (pending) return;
    setError(null);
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
    setPending("request");
    const result = await requestLeaveRequest({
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
    toast.success("Leave request submitted for review.");
    setNote("");
    router.refresh();
  }

  async function handleCancel(id: string) {
    if (pending) return;
    setPending(id);
    const result = await cancelLeaveRequest(id);
    setPending(null);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") router.push("/login");
      return;
    }
    toast.success("Leave request cancelled.");
    router.refresh();
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
          Request time off
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-brand-muted">
          Choose the period you are unavailable. Operations review requests and
          arrange cover for any affected sessions.
        </p>

        {error ? (
          <div role="alert" className="mt-4 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive">
            {error}
          </div>
        ) : null}

        <div className="mt-5 space-y-4">
          <DateTimeFields
            idPrefix="leave-start"
            label="Starts"
            date={start.date}
            time={start.time}
            onChange={setStart}
            disabled={pending !== null}
            timeZone={policy.timeZone}
          />
          <DateTimeFields
            idPrefix="leave-end"
            label="Ends"
            date={end.date}
            time={end.time}
            onChange={setEnd}
            disabled={pending !== null}
            timeZone={policy.timeZone}
          />
          <FormField id="leave-kind" label="Type">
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
                <option value="planned">Planned leave</option>
                <option value="sick">Sick leave</option>
                <option value="other">Other</option>
              </select>
            )}
          </FormField>
          <FormField id="leave-note" label="Private note (optional)">
            {(fieldProps) => (
              <Textarea
                {...fieldProps}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                maxLength={500}
                disabled={pending !== null}
                placeholder="Shared only with leave reviewers"
              />
            )}
          </FormField>
          <Button type="button" onClick={() => void handleRequest()} disabled={pending !== null}>
            {pending === "request" ? "Submitting…" : "Submit leave request"}
          </Button>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
          Your leave
        </h2>
        {leaves.length === 0 ? (
          <div className="rounded-[1.6rem] border border-dashed border-brand-navy/20 bg-white/70 px-5 py-8 text-center text-sm text-brand-muted">
            No leave requests yet.
          </div>
        ) : (
          <div className="space-y-3">
            {leaves.map((leave) => {
              const cancellable =
                (leave.status === "requested" || leave.status === "approved") &&
                Date.parse(leave.ends_at) > Date.parse(nowIso);
              return (
                <article
                  key={leave.id}
                  className="rounded-[1.5rem] border border-brand-line/85 bg-white p-4 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-brand-navy">
                      <LocalDateTime iso={leave.starts_at} timeZone={policy.timeZone} />{" "}
                      →{" "}
                      <LocalDateTime iso={leave.ends_at} timeZone={policy.timeZone} />
                    </p>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${LEAVE_STATUS_STYLES[leave.status] ?? "bg-brand-sand text-brand-muted ring-brand-line"}`}
                    >
                      {LEAVE_STATUS_LABELS[leave.status] ?? leave.status}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-semibold text-brand-muted capitalize">
                    {leave.kind} leave
                  </p>
                  {leave.note ? (
                    <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap text-brand-muted">
                      {leave.note}
                    </p>
                  ) : null}
                  {leave.decision_note ? (
                    <p className="mt-2 rounded-xl bg-brand-cream/55 px-3 py-2 text-xs leading-relaxed text-brand-muted">
                      <span className="font-bold text-brand-navy">
                        {leave.status === "declined"
                          ? "Reason from reviewer:"
                          : "Reviewer note:"}
                      </span>{" "}
                      <span className="whitespace-pre-wrap">{leave.decision_note}</span>
                    </p>
                  ) : null}
                  {cancellable ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-3 border-brand-navy/15 bg-white"
                      disabled={pending !== null}
                      onClick={() => void handleCancel(leave.id)}
                    >
                      {pending === leave.id ? "Cancelling…" : "Cancel request"}
                    </Button>
                  ) : null}
                </article>
              );
            })}
            {leaves.length >= 50 ? (
              <p className="text-xs leading-relaxed text-brand-muted">
                Showing your 50 most relevant requests. Earlier history is
                available to operations.
              </p>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
