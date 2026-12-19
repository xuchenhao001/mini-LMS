"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CalendarPlus,
  CalendarX2,
  Loader2,
  Lock,
  MessageSquareText,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { DateTimePicker, validatePickerValue } from "@/components/consultations/date-time-picker";
import { LocalDateBadge, LocalDateTime } from "@/components/consultations/local-date-time";
import { StatusBadge } from "@/components/consultations/status-badge";
import { FeedbackOutcomeBadge } from "@/components/feedback/outcome-badge";
import type { MyFeedbackSummary } from "@/lib/feedback/types";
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
import { FormField } from "@/components/ui/form-field";
import {
  scheduleFieldError,
  updateConsultationRequest,
} from "@/lib/consultations/client";
import type { Consultation } from "@/lib/consultations/types";
import type { BookingTutor } from "@/lib/operations/types";
import { validateTutorSlot } from "@/lib/scheduling/availability";
import type { SchedulingPolicy } from "@/lib/scheduling/policy";
import { instantToLocalStart } from "@/lib/scheduling/zoned";
import { cn } from "@/lib/utils";

type PendingAction = "cancel" | "reschedule" | null;

export function ConsultationCard({
  consultation,
  policy,
  tutor,
  feedback,
  feedbackInviteOpen = false,
}: {
  consultation: Consultation;
  policy: SchedulingPolicy;
  tutor?: BookingTutor;
  feedback?: Pick<MyFeedbackSummary, "outcome" | "editable" | "voided_at">;
  feedbackInviteOpen?: boolean;
}) {
  const router = useRouter();
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleValue, setRescheduleValue] = useState("");
  const [rescheduleError, setRescheduleError] = useState<string | undefined>();
  const [cancelOpen, setCancelOpen] = useState(false);

  const isScheduled = consultation.status === "scheduled";
  const isCancelled = consultation.status === "cancelled";
  const isCompleted = consultation.status === "completed";
  const fullName = `${consultation.first_name} ${consultation.last_name}`;
  const titleId = `consultation-${consultation.id}-title`;
  const rescheduleInputId = `reschedule-${consultation.id}`;

  const rescheduleAvailability = useMemo(() => {
    if (!tutor) return undefined;
    const ownStart = Date.parse(consultation.scheduled_at);
    const ownEnd = Date.parse(consultation.ends_at);
    return {
      rules: tutor.rules,
      time_off: tutor.time_off,
      busy: tutor.busy.filter(
        (block) =>
          !(
            Date.parse(block.starts_at) === ownStart &&
            Date.parse(block.ends_at) === ownEnd
          ),
      ),
    };
  }, [tutor, consultation.scheduled_at, consultation.ends_at]);

  const dateTone = isCancelled
    ? "bg-brand-sand text-brand-muted"
    : consultation.status === "no_show"
      ? "bg-brand-sand text-status-cancelled"
      : "bg-brand-sky-soft text-brand-navy";

  function openReschedule() {
    if (pendingAction) return;
    setRescheduleValue(
      instantToLocalStart(consultation.scheduled_at, policy.timeZone),
    );
    setRescheduleError(undefined);
    setRescheduleOpen(true);
  }

  async function handleReschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingAction) return;

    const scheduleError = rescheduleAvailability
      ? validateTutorSlot(rescheduleValue, policy, rescheduleAvailability)
      : validatePickerValue(rescheduleValue, policy);
    if (scheduleError) {
      setRescheduleError(scheduleError);
      return;
    }

    setRescheduleError(undefined);
    setPendingAction("reschedule");
    const result = await updateConsultationRequest(consultation.id, {
      localStart: rescheduleValue,
      timeZone: policy.timeZone,
    });

    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }

      const fieldError = scheduleFieldError(result);
      if (fieldError) {
        setRescheduleError(fieldError);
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
          <LocalDateBadge
            iso={consultation.scheduled_at}
            timeZone={consultation.time_zone}
            className={dateTone}
          />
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
            <LocalDateTime
              iso={consultation.scheduled_at}
              timeZone={consultation.time_zone}
            />
            <span className="rounded-full bg-brand-sand px-2 py-0.5 text-xs font-semibold text-brand-muted">
              {consultation.duration_minutes} min
            </span>
            {tutor ? (
              <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full bg-brand-sky-soft px-2 py-0.5 text-xs font-semibold text-brand-navy">
                <Users className="size-3 shrink-0" aria-hidden="true" />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {tutor.display_name}
                </span>
              </span>
            ) : null}
          </p>

          {!isScheduled ? (
            <div className="mt-5">
              <p className="flex items-start gap-2.5 rounded-2xl bg-brand-sand/60 px-3.5 py-3 text-sm leading-relaxed text-brand-muted">
                <Lock
                  className="mt-0.5 size-4 shrink-0 text-brand-muted/80"
                  aria-hidden="true"
                />
                <span>
                  {isCancelled
                    ? "Cancelled consultations are kept for history and cannot be changed. Book a new consultation if you need another time."
                    : consultation.status === "no_show"
                      ? "Your tutor recorded this consultation as a no-show. It is closed and kept for history."
                      : "Your tutor marked this consultation as completed. It is closed and kept for history."}
                </span>
              </p>
              {isCompleted && (feedback || feedbackInviteOpen) ? (
                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  {feedback ? (
                    <>
                      <span className="inline-flex flex-wrap items-center gap-2 text-sm text-brand-muted">
                        You said:
                        <FeedbackOutcomeBadge outcome={feedback.outcome} />
                      </span>
                      <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="text-brand-blue-ink hover:bg-brand-sky-soft"
                      >
                        <Link href={`/feedback/${consultation.id}`}>
                          {feedback.voided_at
                            ? "View feedback"
                            : feedback.editable
                              ? "View or edit feedback"
                              : "View your feedback"}
                        </Link>
                      </Button>
                    </>
                  ) : feedbackInviteOpen ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="border-brand-navy/15 bg-white"
                    >
                      <Link href={`/feedback/${consultation.id}`}>
                        <MessageSquareText className="size-4" aria-hidden="true" />
                        Give feedback
                      </Link>
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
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

              <Button
                asChild
                variant="ghost"
                size="sm"
                className="text-brand-blue-ink hover:bg-brand-sky-soft"
              >
                <a
                  href={`/api/consultations/${consultation.id}/ics`}
                  download
                >
                  <CalendarPlus className="size-4" aria-hidden="true" />
                  Add to calendar
                </a>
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
                        timeZone={consultation.time_zone}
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
              Pick a new date and time for {fullName}. Only times your tutor is
              available are accepted.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleReschedule} className="space-y-4" noValidate>
            <FormField
              id={rescheduleInputId}
              label="New date and time"
              error={rescheduleError}
              hint={
                tutor
                  ? `Times are shown in ${policy.timeZone}. Showing ${tutor.display_name}'s available times.`
                  : `Times are shown in ${policy.timeZone}. Choose an available time in the future.`
              }
            >
              {(fieldProps) => (
                <DateTimePicker
                  {...fieldProps}
                  value={rescheduleValue}
                  onChange={(value) => {
                    setRescheduleValue(value);
                    if (rescheduleError) setRescheduleError(undefined);
                  }}
                  policy={policy}
                  availability={rescheduleAvailability}
                  disabled={pendingAction === "reschedule"}
                />
              )}
            </FormField>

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
