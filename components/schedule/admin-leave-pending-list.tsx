"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { LeaveImpactSessions } from "@/components/schedule/leave-impact-sessions";
import { ConfirmActionDialog } from "@/components/workspace/confirm-action-dialog";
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
  leaveImpactRequest,
  reviewLeaveRequest,
} from "@/lib/operations/client";
import { LEAVE_KIND_LABELS } from "@/lib/operations/labels";
import type {
  LeaveImpact,
  LeaveRequestRow,
} from "@/lib/operations/types";
import { cn } from "@/lib/utils";

type ApproveState = {
  leave: LeaveRequestRow;
  loading: boolean;
  impact: LeaveImpact | null;
  error: string | null;
};

type DeclineState = {
  leave: LeaveRequestRow;
  note: string;
  error: string | null;
};

export function AdminLeavePendingList({
  items,
  timeZone,
}: {
  items: LeaveRequestRow[];
  timeZone: string;
}) {
  const router = useRouter();
  const [approve, setApprove] = useState<ApproveState | null>(null);
  const [decline, setDecline] = useState<DeclineState | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [decliningId, setDecliningId] = useState<string | null>(null);

  async function loadImpact(leave: LeaveRequestRow) {
    setApprove({ leave, loading: true, impact: null, error: null });
    const result = await leaveImpactRequest({
      tutorId: leave.tutor_id,
      startsAt: leave.starts_at,
      endsAt: leave.ends_at,
    });
    if (result.ok) {
      setApprove((current) =>
        current && current.leave.id === leave.id
          ? { ...current, loading: false, impact: result.data.impact }
          : current,
      );
      return;
    }
    if (result.code === "unauthenticated") {
      router.push("/login");
      return;
    }
    setApprove((current) =>
      current && current.leave.id === leave.id
        ? { ...current, loading: false, error: result.message }
        : current,
    );
  }

  async function confirmApprove() {
    if (!approve || !approve.impact || approvingId) return;
    const leave = approve.leave;
    setApprovingId(leave.id);
    const result = await reviewLeaveRequest(leave.id, "approved");
    setApprovingId(null);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      if (result.code === "conflict" || result.code === "not_found") {
        setApprove(null);
        router.refresh();
      }
      return;
    }

    const affected = result.data.review.affected_sessions;
    toast.success(
      affected > 0
        ? `Leave approved. ${affected} scheduled ${affected === 1 ? "session" : "sessions"} opened for cover.`
        : "Leave approved. No new cover requests were needed.",
      {
        action: {
          label: "Cover queue",
          onClick: () => router.push("/admin/cover"),
        },
      },
    );
    setApprove(null);
    router.refresh();
  }

  async function confirmDecline() {
    if (!decline || decliningId) return;
    const note = decline.note.trim();
    if (!note) {
      setDecline((current) =>
        current ? { ...current, error: "Add a reason for declining leave." } : current,
      );
      return;
    }
    const leave = decline.leave;
    setDecliningId(leave.id);
    const result = await reviewLeaveRequest(leave.id, "declined", note);
    setDecliningId(null);
    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      if (result.code === "conflict" || result.code === "not_found") {
        toast.error(result.message);
        setDecline(null);
        router.refresh();
        return;
      }
      setDecline((current) =>
        current ? { ...current, error: result.message } : current,
      );
      return;
    }
    toast.success("Leave declined. The tutor can see the reason.");
    setDecline(null);
    router.refresh();
  }

  const impact = approve?.impact ?? null;
  const approvePending = approvingId !== null && approvingId === approve?.leave.id;
  const approveDescription = (() => {
    if (!approve) return "";
    if (approve.loading) {
      return "Checking which future scheduled sessions fall inside this leave range.";
    }
    if (approve.error) {
      return "Affected sessions could not be checked yet. Retry before approving.";
    }
    if (!impact) return "Review the affected sessions before approving.";
    if (impact.affected_count > 0) {
      return `${impact.affected_count} future scheduled ${
        impact.affected_count === 1 ? "session" : "sessions"
      } will be opened for cover. ${approve.leave.tutor_name} will be notified that leave is approved.`;
    }
    if (impact.session_count > 0) {
      return `All ${impact.session_count} overlapping ${
        impact.session_count === 1 ? "session already has" : "sessions already have"
      } an open cover request, so no new requests are needed. ${approve.leave.tutor_name} will be notified.`;
    }
    return `No future scheduled sessions fall inside this range. ${approve.leave.tutor_name} will be notified that leave is approved.`;
  })();

  return (
    <>
      <div className="space-y-3">
        {items.map((leave) => {
          const isApproving = approvingId === leave.id;
          const isDeclining = decliningId === leave.id;
          return (
            <article
              key={leave.id}
              className="rounded-[1.6rem] border border-brand-line/85 bg-white p-4 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)] sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-extrabold tracking-[-0.015em] text-brand-navy">
                      {leave.tutor_name}
                    </h3>
                    <span className="inline-flex rounded-full bg-brand-sand px-2.5 py-1 text-xs leading-none font-bold text-brand-navy">
                      {LEAVE_KIND_LABELS[leave.kind]}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm break-all text-brand-muted">
                    {leave.tutor_email ?? "No email"}
                  </p>
                  <p className="mt-2.5 text-sm leading-relaxed font-semibold text-brand-navy">
                    <LocalDateTime
                      iso={leave.starts_at}
                      timeZone={timeZone}
                      className="font-bold"
                    />{" "}
                    <span aria-hidden="true">→</span>
                    <span className="sr-only">to</span>{" "}
                    <LocalDateTime
                      iso={leave.ends_at}
                      timeZone={timeZone}
                      className="font-bold"
                    />
                  </p>
                  <p className="mt-1 text-xs font-semibold text-brand-muted">
                    Submitted{" "}
                    <LocalDateTime iso={leave.created_at} timeZone={timeZone} />
                  </p>
                  {leave.note ? (
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed whitespace-pre-wrap text-brand-muted">
                      {leave.note}
                    </p>
                  ) : null}
                  <p
                    className={cn(
                      "mt-2.5 inline-flex items-center rounded-full px-2.5 py-1 text-xs leading-none font-bold",
                      leave.affected_count > 0
                        ? "bg-brand-sky-soft text-brand-navy"
                        : "bg-brand-cream text-brand-muted ring-1 ring-brand-line",
                    )}
                  >
                    {leave.affected_count > 0
                      ? `Affects ${leave.affected_count} scheduled ${
                          leave.affected_count === 1 ? "session" : "sessions"
                        } · will open cover`
                      : "No future sessions affected"}
                  </p>
                </div>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-col sm:items-stretch">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isApproving || isDeclining}
                    onClick={() => void loadImpact(leave)}
                  >
                    {isApproving ? "Approving…" : "Review & approve"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isApproving || isDeclining}
                    onClick={() => {
                      setDecline({ leave, note: "", error: null });
                    }}
                    className="border-brand-navy/15 bg-white"
                  >
                    {isDeclining ? "Declining…" : "Decline"}
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <ConfirmActionDialog
        open={Boolean(approve)}
        onOpenChange={(open) => {
          if (!open && !approvePending) setApprove(null);
        }}
        title={
          approve
            ? `Approve leave for ${approve.leave.tutor_name}?`
            : "Approve leave?"
        }
        description={approveDescription}
        confirmLabel={
          impact && impact.affected_count > 0
            ? `Approve & open ${impact.affected_count} cover ${
                impact.affected_count === 1 ? "request" : "requests"
              }`
            : "Approve leave"
        }
        pendingLabel="Approving…"
        pending={approvePending}
        confirmDisabled={!impact || Boolean(approve?.loading) || Boolean(approve?.error)}
        onConfirm={() => void confirmApprove()}
      >
        {approve?.loading ? (
          <p className="flex items-center gap-2 rounded-2xl bg-brand-cream/40 px-4 py-3 text-sm text-brand-muted">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Checking affected sessions…
          </p>
        ) : approve?.error ? (
          <div
            role="alert"
            className="space-y-3 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            <p>{approve.error}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-brand-navy/15 bg-white text-brand-navy"
              onClick={() => approve && void loadImpact(approve.leave)}
            >
              Retry check
            </Button>
          </div>
        ) : impact ? (
          <LeaveImpactSessions impact={impact} />
        ) : null}
      </ConfirmActionDialog>

      <Dialog
        open={Boolean(decline)}
        onOpenChange={(open) => {
          if (!open && !decliningId) setDecline(null);
        }}
      >
        <DialogContent className="max-w-[calc(100vw-2rem)] gap-0 overflow-hidden rounded-[1.5rem] border border-brand-line bg-white p-0 text-brand-navy ring-brand-navy/10 sm:max-w-lg">
          <div className="space-y-4 p-6">
            <DialogHeader className="gap-1.5 text-left">
              <DialogTitle className="text-lg leading-snug font-extrabold tracking-[-0.02em] text-brand-navy">
                Decline leave for {decline?.leave.tutor_name}?
              </DialogTitle>
              <DialogDescription className="text-sm leading-relaxed text-brand-muted">
                No cover requests are opened. The tutor is notified and will see
                this reason on their leave history.
              </DialogDescription>
            </DialogHeader>
            <div>
              <label
                htmlFor="decline-leave-reason"
                className="mb-1.5 block text-sm font-bold text-brand-navy"
              >
                Reason for declining
              </label>
              <Textarea
                id="decline-leave-reason"
                value={decline?.note ?? ""}
                onChange={(event) =>
                  setDecline((current) =>
                    current
                      ? { ...current, note: event.target.value, error: null }
                      : current,
                  )
                }
                rows={3}
                maxLength={500}
                required
                disabled={decliningId !== null}
                aria-invalid={Boolean(decline?.error)}
                aria-describedby={
                  decline?.error ? "decline-leave-reason-error" : "decline-leave-reason-count"
                }
                placeholder="Explain briefly why this leave cannot be approved."
                className={cn(fieldTextareaClass, "min-h-24 text-sm")}
              />
              {decline?.error ? (
                <p
                  id="decline-leave-reason-error"
                  role="alert"
                  className="mt-1.5 text-sm font-medium text-destructive"
                >
                  {decline.error}
                </p>
              ) : (
                <p
                  id="decline-leave-reason-count"
                  className="mt-1.5 text-xs text-brand-muted"
                >
                  {decline?.note.length ?? 0}/500 characters
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 rounded-b-[1.5rem] border-t border-brand-line/70 bg-brand-cream/45 px-6 py-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={decliningId !== null}
              onClick={() => setDecline(null)}
              className="border-brand-navy/15 bg-white"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={decliningId !== null}
              onClick={() => void confirmDecline()}
            >
              {decliningId ? "Declining…" : "Decline leave"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
