"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { DateTimeFields } from "@/components/schedule/date-time-fields";
import { LeaveImpactSessions } from "@/components/schedule/leave-impact-sessions";
import { Button } from "@/components/ui/button";
import { fieldControlClass, fieldTextareaClass } from "@/components/ui/form-field";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { adminCreateLeaveRequest, leaveImpactRequest } from "@/lib/operations/client";
import type { LeaveImpact, TutorSummary } from "@/lib/operations/types";
import {
  addCalendarDays,
  dateAndTimeToInstant,
} from "@/lib/scheduling/calendar";
import type { SchedulingPolicy } from "@/lib/scheduling/policy";
import { cn } from "@/lib/utils";

type PreviewState =
  | { status: "idle" }
  | { status: "loading"; key: string }
  | { status: "ready"; key: string; impact: LeaveImpact }
  | { status: "error"; key: string; message: string };

export function RecordLeaveSheet({
  open,
  closeHref,
  policy,
  tutors,
  today,
}: {
  open: boolean;
  closeHref: string;
  policy: SchedulingPolicy;
  tutors: TutorSummary[];
  today: string;
}) {
  const router = useRouter();
  const [tutorId, setTutorId] = useState("");
  const [tutorQuery, setTutorQuery] = useState("");
  const [start, setStart] = useState({ date: today, time: "09:00" });
  const [end, setEnd] = useState({
    date: addCalendarDays(today, 1),
    time: "17:00",
  });
  const [kind, setKind] = useState<"planned" | "sick" | "other">("sick");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<PreviewState>({ status: "idle" });

  const visibleTutors = useMemo(() => {
    const query = tutorQuery.trim().toLowerCase();
    const filtered = query
      ? tutors.filter((tutor) =>
          tutor.display_name.toLowerCase().includes(query),
        )
      : tutors;
    // Keep an existing selection visible even if the user then narrows the
    // search, so a hidden tutor can never be submitted by accident.
    if (tutorId && !filtered.some((tutor) => tutor.id === tutorId)) {
      const selected = tutors.find((tutor) => tutor.id === tutorId);
      if (selected) return [selected, ...filtered];
    }
    return filtered;
  }, [tutorQuery, tutors, tutorId]);

  const startResult = dateAndTimeToInstant(start.date, start.time, policy.timeZone);
  const endResult = dateAndTimeToInstant(end.date, end.time, policy.timeZone);
  const startIso = startResult.ok ? startResult.iso : null;
  const endIso = endResult.ok ? endResult.iso : null;
  const canPreview = Boolean(
    tutorId && startIso && endIso && Date.parse(endIso) > Date.parse(startIso),
  );
  const previewKey = `${tutorId}|${startIso ?? ""}|${endIso ?? ""}`;

  useEffect(() => {
    if (!open || !canPreview || !tutorId || !startIso || !endIso) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      setPreview({ status: "loading", key: previewKey });
      void leaveImpactRequest({
        tutorId,
        startsAt: startIso,
        endsAt: endIso,
      }).then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setPreview({
            status: "ready",
            key: previewKey,
            impact: result.data.impact,
          });
        } else {
          setPreview({
            status: "error",
            key: previewKey,
            message: result.message,
          });
        }
      });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, canPreview, tutorId, startIso, endIso, previewKey]);

  function close() {
    if (pending) return;
    router.replace(closeHref, { scroll: false });
  }

  function applyPreset(preset: "tomorrow" | "next7" | "next14") {
    if (preset === "tomorrow") {
      setStart({ date: addCalendarDays(today, 1), time: "09:00" });
      setEnd({ date: addCalendarDays(today, 1), time: "17:00" });
    } else if (preset === "next7") {
      setStart({ date: today, time: "09:00" });
      setEnd({ date: addCalendarDays(today, 7), time: "17:00" });
    } else {
      setStart({ date: today, time: "09:00" });
      setEnd({ date: addCalendarDays(today, 14), time: "17:00" });
    }
    setError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);

    if (!tutorId) {
      setError("Choose a tutor.");
      return;
    }
    if (!startResult.ok) {
      setError(startResult.message);
      return;
    }
    if (!endResult.ok) {
      setError(endResult.message);
      return;
    }
    if (Date.parse(endResult.iso) <= Date.parse(startResult.iso)) {
      setError("Leave must end after it starts.");
      return;
    }

    setPending(true);
    const result = await adminCreateLeaveRequest({
      tutorId,
      startsAt: startResult.iso,
      endsAt: endResult.iso,
      kind,
      note: note.trim() || undefined,
    });
    setPending(false);
    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      setError(result.message);
      return;
    }

    const currentImpact =
      preview.status === "ready" && preview.key === previewKey
        ? preview.impact
        : null;
    toast.success(
      currentImpact
        ? currentImpact.affected_count > 0
          ? `Leave recorded. ${currentImpact.affected_count} scheduled ${
              currentImpact.affected_count === 1 ? "session" : "sessions"
            } flagged for cover.`
          : "Leave recorded. No sessions needed cover."
        : "Leave recorded.",
    );
    router.replace(closeHref, { scroll: false });
    router.refresh();
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <SheetContent
        showCloseButton
        className="w-full gap-0 border-brand-line bg-white p-0 sm:max-w-xl"
      >
        <div className="border-b border-brand-line/70 px-6 py-5 pr-14">
          <SheetTitle className="text-xl leading-tight font-extrabold tracking-[-0.025em] text-brand-navy">
            Record leave directly
          </SheetTitle>
          <SheetDescription className="mt-1 text-sm leading-relaxed text-brand-muted">
            For same-day sick leave or when a tutor cannot submit a request
            themselves. The leave is approved immediately and sessions in the
            range are flagged for cover.
          </SheetDescription>
        </div>

        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {error ? (
              <div
                role="alert"
                className="rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive"
              >
                {error}
              </div>
            ) : null}

            <div className="space-y-2">
              <label
                htmlFor="record-leave-tutor-search"
                className="block text-sm font-bold text-brand-navy"
              >
                Find a tutor
              </label>
              <input
                id="record-leave-tutor-search"
                type="search"
                value={tutorQuery}
                onChange={(event) => setTutorQuery(event.target.value)}
                placeholder="Find a tutor by name"
                disabled={pending}
                className={cn(fieldControlClass, "h-11 w-full text-sm")}
              />
              <select
                id="record-leave-tutor"
                aria-label="Tutor"
                value={tutorId}
                onChange={(event) => setTutorId(event.target.value)}
                disabled={pending}
                className="h-11 w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy"
              >
                <option value="">
                  {visibleTutors.length === 0
                    ? "No tutors match that name"
                    : "Choose a tutor"}
                </option>
                {visibleTutors.map((tutor) => (
                  <option key={tutor.id} value={tutor.id}>
                    {tutor.display_name}
                    {tutor.is_active ? "" : " (inactive)"}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-bold text-brand-navy">Quick ranges</p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["tomorrow", "Tomorrow, 9–5"],
                    ["next7", "Next 7 days"],
                    ["next14", "Next 14 days"],
                  ] as const
                ).map(([preset, label]) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => applyPreset(preset)}
                    className="h-9 border-brand-navy/15 bg-white text-xs"
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <DateTimeFields
              idPrefix="record-leave-start"
              label="Starts"
              date={start.date}
              time={start.time}
              onChange={setStart}
              disabled={pending}
              timeZone={policy.timeZone}
            />
            <DateTimeFields
              idPrefix="record-leave-end"
              label="Ends"
              date={end.date}
              time={end.time}
              onChange={setEnd}
              disabled={pending}
              timeZone={policy.timeZone}
            />

            <div className="space-y-2">
              <label
                htmlFor="record-leave-kind"
                className="block text-sm font-bold text-brand-navy"
              >
                Type
              </label>
              <select
                id="record-leave-kind"
                value={kind}
                onChange={(event) =>
                  setKind(event.target.value as "planned" | "sick" | "other")
                }
                disabled={pending}
                className="h-11 w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy"
              >
                <option value="sick">Sick leave</option>
                <option value="planned">Planned leave</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="record-leave-note"
                className="block text-sm font-bold text-brand-navy"
              >
                Private note (optional)
              </label>
              <Textarea
                id="record-leave-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={2}
                maxLength={500}
                placeholder="Shared only with leave reviewers"
                disabled={pending}
                className={cn(fieldTextareaClass, "min-h-20 text-sm")}
              />
            </div>

            <section
              aria-live="polite"
              aria-label="Affected sessions preview"
              className="space-y-2.5 rounded-2xl border border-brand-line/80 bg-brand-cream/35 p-4"
            >
              <h3 className="text-sm font-extrabold text-brand-navy">
                What this will affect
              </h3>
              {!tutorId ? (
                <p className="text-sm text-brand-muted">
                  Choose a tutor to preview sessions in this range.
                </p>
              ) : !canPreview ? (
                <p className="text-sm text-brand-muted">
                  Choose a valid range with the end after the start.
                </p>
              ) : preview.status === "ready" && preview.key === previewKey ? (
                <>
                  <p className="text-sm font-semibold text-brand-navy">
                    {preview.impact.affected_count > 0
                      ? `${preview.impact.affected_count} scheduled ${
                          preview.impact.affected_count === 1 ? "session" : "sessions"
                        } will be flagged for cover immediately.`
                      : preview.impact.session_count > 0
                        ? "Overlapping sessions already have cover requests open."
                        : "No future scheduled sessions fall inside this range."}
                  </p>
                  <LeaveImpactSessions
                    impact={preview.impact}
                    emptyCopy="No sessions will be flagged for cover."
                  />
                </>
              ) : preview.status === "error" && preview.key === previewKey ? (
                <p className="text-sm text-destructive">{preview.message}</p>
              ) : (
                <p className="flex items-center gap-2 text-sm text-brand-muted">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Checking affected sessions…
                </p>
              )}
            </section>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-brand-line/70 bg-brand-cream/40 px-6 py-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={close}
              className="border-brand-navy/15 bg-white"
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Recording…" : "Record approved leave"}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
