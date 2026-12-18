"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CalendarX2,
  Loader2,
  Lock,
  RotateCcw,
  SquareCheckBig,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { LocalDateBadge, LocalDateTime } from "@/components/consultations/local-date-time";
import { StatusBadge } from "@/components/consultations/status-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateConsultationRequest } from "@/lib/consultations/client";
import {
  dateTimeLocalToIso,
  toDateTimeLocalValue,
} from "@/lib/consultations/format";
import { PAST_SCHEDULE_MESSAGE } from "@/lib/consultations/validation";
import type { Consultation } from "@/lib/consultations/types";
import { cn } from "@/lib/utils";

type PendingAction = "toggle" | "cancel" | "reschedule" | null;

export function ConsultationCard({
  consultation,
}: {
  consultation: Consultation;
}) {
  const router = useRouter();
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleValue, setRescheduleValue] = useState("");
  const [rescheduleError, setRescheduleError] = useState<string | undefined>();
  const [cancelOpen, setCancelOpen] = useState(false);

  const isCancelled = consultation.status === "cancelled";
  const isCompleted = consultation.status === "completed";
  const fullName = `${consultation.first_name} ${consultation.last_name}`;
  const titleId = `consultation-${consultation.id}-title`;
  const rescheduleInputId = `reschedule-${consultation.id}`;
  const rescheduleErrorId = `reschedule-${consultation.id}-error`;
  const rescheduleHintId = `reschedule-${consultation.id}-hint`;

  const dateTone = isCancelled
    ? "bg-brand-sand text-brand-muted"
    : isCompleted
      ? "bg-brand-lime/75 text-brand-navy"
      : "bg-brand-sky-soft text-brand-navy";

  async function handleToggle() {
    if (pendingAction) return;

    setPendingAction("toggle");
    const nextStatus = isCompleted ? "scheduled" : "completed";
    const result = await updateConsultationRequest(consultation.id, {
      status: nextStatus,
    });

    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      toast.error(result.message);
      setPendingAction(null);
      if (result.code === "conflict" || result.code === "not_found") {
        router.refresh();
      }
      return;
    }

    toast.success(
      nextStatus === "completed"
        ? "Consultation marked as complete."
        : "Consultation marked as incomplete.",
    );
    setPendingAction(null);
    router.refresh();
  }

  function openReschedule() {
    if (pendingAction) return;
    setRescheduleValue(toDateTimeLocalValue(consultation.scheduled_at));
    setRescheduleError(undefined);
    setRescheduleOpen(true);
  }

  async function handleReschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingAction) return;

    const iso = dateTimeLocalToIso(rescheduleValue);
    if (!iso) {
      setRescheduleError("Choose a valid date and time.");
      return;
    }
    if (Date.parse(iso) <= Date.now()) {
      setRescheduleError(PAST_SCHEDULE_MESSAGE);
      return;
    }

    setRescheduleError(undefined);
    setPendingAction("reschedule");
    const result = await updateConsultationRequest(consultation.id, {
      scheduledAt: iso,
    });

    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }

      if (result.fieldErrors?.scheduledAt?.[0]) {
        setRescheduleError(result.fieldErrors.scheduledAt[0]);
        setPendingAction(null);
        return;
      }

      if (result.code === "conflict" || result.code === "not_found") {
        setRescheduleOpen(false);
        toast.error(result.message);
        router.refresh();
      } else {
        setRescheduleError(result.message);
      }
      setPendingAction(null);
      return;
    }

    setPendingAction(null);
    setRescheduleOpen(false);
    toast.success("Consultation rescheduled.");
    router.refresh();
  }

  async function handleCancel() {
    if (pendingAction) return;

    setPendingAction("cancel");
    const result = await updateConsultationRequest(consultation.id, {
      status: "cancelled",
    });

    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      toast.error(result.message);
      setPendingAction(null);
      if (result.code === "conflict" || result.code === "not_found") {
        setCancelOpen(false);
        router.refresh();
      }
      return;
    }

    setPendingAction(null);
    setCancelOpen(false);
    toast.success("Consultation cancelled.");
    router.refresh();
  }

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        "rounded-[1.75rem] border p-5 shadow-[0_20px_50px_-42px_rgba(12,49,102,0.3)] transition-shadow duration-200 sm:p-6",
        isCancelled
          ? "border-brand-line/60 bg-white/55"
          : "border-brand-line/85 bg-white hover:shadow-[0_24px_55px_-40px_rgba(12,49,102,0.45)]",
      )}
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-6">
        <div className="flex items-center justify-between gap-4 sm:flex-col sm:justify-start">
          <LocalDateBadge iso={consultation.scheduled_at} className={dateTone} />
          <StatusBadge status={consultation.status} className="sm:hidden" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <h3
                id={titleId}
                className="text-lg leading-tight font-extrabold tracking-[-0.02em] text-brand-navy sm:text-[1.2rem]"
              >
                Consultation for {fullName}
              </h3>
              <p className="mt-2 max-w-[60ch] text-[0.95rem] leading-relaxed text-brand-muted text-pretty">
                {consultation.reason}
              </p>
            </div>
            <StatusBadge
              status={consultation.status}
              className="hidden sm:inline-flex"
            />
          </div>

          <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-brand-navy/85">
            <CalendarClock
              className="size-4 shrink-0 text-brand-blue-ink"
              aria-hidden="true"
            />
            <LocalDateTime iso={consultation.scheduled_at} />
          </p>

          {isCancelled ? (
            <p className="mt-5 flex items-start gap-2.5 rounded-2xl bg-brand-sand/60 px-3.5 py-3 text-sm leading-relaxed text-brand-muted">
              <Lock
                className="mt-0.5 size-4 shrink-0 text-brand-muted/80"
                aria-hidden="true"
              />
              <span>
                Cancelled consultations are kept for history and cannot be
                changed. Book a new consultation if you need another time.
              </span>
            </p>
          ) : (
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant={isCompleted ? "outline" : "secondary"}
                size="sm"
                onClick={handleToggle}
                disabled={pendingAction !== null}
                className={cn(
                  isCompleted
                    ? "border-brand-navy/15 bg-white"
                    : "bg-brand-sky-soft text-brand-navy hover:bg-[#dde9ff]",
                )}
              >
                {pendingAction === "toggle" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : isCompleted ? (
                  <RotateCcw className="size-4" aria-hidden="true" />
                ) : (
                  <SquareCheckBig className="size-4" aria-hidden="true" />
                )}
                {pendingAction === "toggle"
                  ? isCompleted
                    ? "Reopening…"
                    : "Saving…"
                  : isCompleted
                    ? "Mark incomplete"
                    : "Mark complete"}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openReschedule}
                disabled={pendingAction !== null}
                className="border-brand-navy/15 bg-white"
              >
                <CalendarClock className="size-4" aria-hidden="true" />
                Reschedule
              </Button>

              <AlertDialog
                open={cancelOpen}
                onOpenChange={(open) => {
                  if (pendingAction !== "cancel") setCancelOpen(open);
                }}
              >
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pendingAction !== null}
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <X className="size-4" aria-hidden="true" />
                    Cancel
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent className="gap-4 rounded-[1.75rem] bg-white p-6 ring-brand-navy/10 sm:max-w-md">
                  <AlertDialogHeader className="gap-2">
                    <AlertDialogMedia className="mb-1 flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
                      <CalendarX2 className="size-6" aria-hidden="true" />
                    </AlertDialogMedia>
                    <AlertDialogTitle className="text-xl font-extrabold tracking-[-0.02em] text-brand-navy">
                      Cancel this consultation?
                    </AlertDialogTitle>
                    <AlertDialogDescription className="text-sm leading-relaxed text-brand-muted">
                      The consultation for {fullName} on{" "}
                      <LocalDateTime
                        iso={consultation.scheduled_at}
                        className="font-semibold text-brand-navy"
                      />{" "}
                      will be marked as cancelled. It stays in your history and
                      cannot be changed afterwards.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter className="mx-0 mb-0 mt-1 gap-2 rounded-none border-0 bg-transparent p-0 sm:justify-end">
                    <AlertDialogCancel
                      variant="outline"
                      size="sm"
                      disabled={pendingAction === "cancel"}
                      className="border-brand-navy/15"
                    >
                      Keep consultation
                    </AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      size="sm"
                      disabled={pendingAction !== null}
                      onClick={(event) => {
                        event.preventDefault();
                        void handleCancel();
                      }}
                    >
                      {pendingAction === "cancel" ? (
                        <>
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden="true"
                          />
                          Cancelling…
                        </>
                      ) : (
                        "Cancel consultation"
                      )}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={rescheduleOpen}
        onOpenChange={(open) => {
          if (pendingAction !== "reschedule") setRescheduleOpen(open);
        }}
      >
        <DialogContent className="gap-5 rounded-[1.75rem] bg-white p-6 ring-brand-navy/10 sm:max-w-md">
          <DialogHeader className="gap-1.5">
            <DialogTitle className="text-xl font-extrabold tracking-[-0.02em] text-brand-navy">
              Reschedule consultation
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-brand-muted">
              Pick a new date and time for {fullName}. The consultation stays
              scheduled; if it was completed, it returns to scheduled.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleReschedule} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label
                htmlFor={rescheduleInputId}
                className="text-sm font-semibold text-brand-navy"
              >
                New date and time
              </Label>
              <Input
                id={rescheduleInputId}
                type="datetime-local"
                value={rescheduleValue}
                onChange={(event) => {
                  setRescheduleValue(event.target.value);
                  if (rescheduleError) setRescheduleError(undefined);
                }}
                aria-invalid={Boolean(rescheduleError)}
                aria-describedby={
                  rescheduleError ? rescheduleErrorId : rescheduleHintId
                }
                className="h-12 rounded-xl border-brand-navy/15 bg-brand-cream/40 px-3.5 text-base focus-visible:border-brand-blue focus-visible:bg-white"
              />
              {rescheduleError ? (
                <p
                  id={rescheduleErrorId}
                  className="text-sm font-medium text-destructive"
                >
                  {rescheduleError}
                </p>
              ) : (
                <p
                  id={rescheduleHintId}
                  className="text-xs leading-relaxed text-brand-muted"
                >
                  Shown in your local time zone. Choose a time in the future.
                </p>
              )}
            </div>

            <DialogFooter className="mx-0 mb-0 mt-2 flex-col-reverse gap-2.5 rounded-none border-0 bg-transparent p-0 sm:flex-row sm:justify-end">
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pendingAction === "reschedule"}
                  className="border-brand-navy/15"
                >
                  Keep current time
                </Button>
              </DialogClose>
              <Button
                type="submit"
                size="sm"
                disabled={pendingAction === "reschedule"}
              >
                {pendingAction === "reschedule" ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Saving…
                  </>
                ) : (
                  "Save new time"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </article>
  );
}
