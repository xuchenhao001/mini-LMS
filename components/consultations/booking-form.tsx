"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, CalendarPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { BriefAssistant } from "@/components/consultations/brief-assistant";
import { DateTimePicker } from "@/components/consultations/date-time-picker";
import { Button } from "@/components/ui/button";
import { FormField, fieldControlClass, fieldTextareaClass } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  createConsultationRequest,
  scheduleFieldError,
} from "@/lib/consultations/client";
import {
  MAX_NAME_LENGTH,
  MAX_REASON_LENGTH,
} from "@/lib/consultations/validation";
import { validateTutorSlot } from "@/lib/scheduling/availability";
import type { SchedulingPolicy } from "@/lib/scheduling/policy";
import {
  formatTimeLabel,
  formatWeekdayList,
} from "@/lib/scheduling/slots";
import type { BookingTutor } from "@/lib/operations/types";

type FieldKey = "firstName" | "lastName" | "tutorId" | "reason" | "scheduledAt";
type FieldErrors = Partial<Record<FieldKey, string>>;

const FIELD_ORDER: FieldKey[] = [
  "firstName",
  "lastName",
  "tutorId",
  "reason",
  "scheduledAt",
];

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function BookingForm({
  defaultFirstName = "",
  defaultLastName = "",
  policy,
  tutors,
}: {
  defaultFirstName?: string;
  defaultLastName?: string;
  policy: SchedulingPolicy;
  tutors: BookingTutor[];
}) {
  const router = useRouter();
  const [values, setValues] = useState({
    firstName: defaultFirstName,
    lastName: defaultLastName,
    reason: "",
    scheduledLocalStart: "",
  });
  const [tutorId, setTutorId] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const firstNameRef = useRef<HTMLInputElement>(null);
  const lastNameRef = useRef<HTMLInputElement>(null);
  const tutorRef = useRef<HTMLSelectElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const scheduledAtRef = useRef<HTMLButtonElement>(null);
  const selectedTutor = tutors.find((tutor) => tutor.id === tutorId);

  function focusFirstError(nextErrors: FieldErrors) {
    const first = FIELD_ORDER.find((field) => nextErrors[field]);
    if (!first) return;

    const refs = {
      firstName: firstNameRef,
      lastName: lastNameRef,
      tutorId: tutorRef,
      reason: reasonRef,
      scheduledAt: scheduledAtRef,
    };
    refs[first].current?.focus();
  }

  function updateTutor(value: string) {
    setTutorId(value);
    setValues((previous) => ({ ...previous, scheduledLocalStart: "" }));
    setErrors((previous) => ({
      ...previous,
      tutorId: undefined,
      scheduledAt: undefined,
    }));
    if (formError) setFormError(null);
  }

  function updateField(
    field: "firstName" | "lastName" | "reason",
    value: string,
  ) {
    setValues((previous) => ({ ...previous, [field]: value }));
    if (errors[field]) {
      setErrors((previous) => ({ ...previous, [field]: undefined }));
    }
    if (formError) setFormError(null);
  }

  function updateScheduledLocalStart(value: string) {
    setValues((previous) => ({ ...previous, scheduledLocalStart: value }));
    if (errors.scheduledAt) {
      setErrors((previous) => ({ ...previous, scheduledAt: undefined }));
    }
    if (formError) setFormError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    const nextErrors: FieldErrors = {};
    const firstName = values.firstName.trim();
    const lastName = values.lastName.trim();
    const reason = values.reason.trim();

    if (!firstName) nextErrors.firstName = "Enter a first name.";
    if (!lastName) nextErrors.lastName = "Enter a last name.";
    if (!tutorId || !selectedTutor) nextErrors.tutorId = "Choose a tutor.";
    if (!reason) nextErrors.reason = "Enter a reason for the consultation.";

    const localStart = values.scheduledLocalStart;
    if (!localStart) {
      nextErrors.scheduledAt = "Choose a date and time.";
    } else if (selectedTutor) {
      const scheduleError = validateTutorSlot(localStart, policy, selectedTutor);
      if (scheduleError) nextErrors.scheduledAt = scheduleError;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError(null);
      focusFirstError(nextErrors);
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    const idempotencyKey =
      idempotencyKeyRef.current ?? newIdempotencyKey();
    idempotencyKeyRef.current = idempotencyKey;

    const result = await createConsultationRequest(
      {
        firstName,
        lastName,
        reason,
        tutorId,
        localStart,
        timeZone: policy.timeZone,
      },
      { idempotencyKey },
    );

    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }

      setIsSubmitting(false);
      const serverFieldErrors: FieldErrors = {
        firstName: result.fieldErrors?.firstName?.[0],
        lastName: result.fieldErrors?.lastName?.[0],
        tutorId: result.fieldErrors?.tutorId?.[0],
        reason: result.fieldErrors?.reason?.[0],
        scheduledAt: scheduleFieldError(result),
      };
      const hasFieldErrors = Object.values(serverFieldErrors).some(Boolean);

      if (hasFieldErrors) {
        // The user must edit the form, so the next submit is a new attempt.
        idempotencyKeyRef.current = null;
        setErrors(serverFieldErrors);
        focusFirstError(serverFieldErrors);
      } else {
        // Network/5xx failures keep the key so a retry cannot double-book.
        setFormError(result.message);
      }
      return;
    }

    idempotencyKeyRef.current = null;
    toast.success("Consultation booked.");
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm leading-snug font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <FormField
          id="booking-first-name"
          label="First name"
          error={errors.firstName}
        >
          {(fieldProps) => (
            <Input
              {...fieldProps}
              ref={firstNameRef}
              name="firstName"
              type="text"
              autoComplete="given-name"
              placeholder="Mia"
              maxLength={MAX_NAME_LENGTH}
              value={values.firstName}
              onChange={(event) => updateField("firstName", event.target.value)}
              className={fieldControlClass}
            />
          )}
        </FormField>

        <FormField
          id="booking-last-name"
          label="Last name"
          error={errors.lastName}
        >
          {(fieldProps) => (
            <Input
              {...fieldProps}
              ref={lastNameRef}
              name="lastName"
              type="text"
              autoComplete="family-name"
              placeholder="Chen"
              maxLength={MAX_NAME_LENGTH}
              value={values.lastName}
              onChange={(event) => updateField("lastName", event.target.value)}
              className={fieldControlClass}
            />
          )}
        </FormField>
      </div>

      <FormField
        id="booking-tutor"
        label="Tutor"
        error={errors.tutorId}
        hint="Choose who you would like to see. Available dates and times update to match their schedule."
      >
        {(fieldProps) => (
          <select
            {...fieldProps}
            ref={tutorRef}
            name="tutorId"
            value={tutorId}
            onChange={(event) => updateTutor(event.target.value)}
            disabled={isSubmitting || tutors.length === 0}
            className={`${fieldControlClass} appearance-auto`}
          >
            <option value="">
              {tutors.length === 0 ? "No tutors available" : "Choose a tutor"}
            </option>
            {tutors.map((tutor) => (
              <option key={tutor.id} value={tutor.id}>
                {tutor.display_name}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <div className="space-y-3">
        <FormField
          id="booking-reason"
          label="Reason for consultation"
          error={errors.reason}
          hint="Keep it short and specific so your tutor can prepare."
        >
          {(fieldProps) => (
            <Textarea
              {...fieldProps}
              ref={reasonRef}
              name="reason"
              rows={4}
              placeholder="What would you like help with? For example, Maths Methods 1/2 calculus or UCAT timing."
              maxLength={MAX_REASON_LENGTH}
              value={values.reason}
              onChange={(event) => updateField("reason", event.target.value)}
              className={fieldTextareaClass}
            />
          )}
        </FormField>
        <BriefAssistant
          brief={values.reason}
          onApplyDraft={(draft) => updateField("reason", draft)}
        />
      </div>

      <FormField
        id="booking-scheduled-at"
        label="Date and time"
        error={errors.scheduledAt}
        hint={
          selectedTutor ? (
            <>
              Times are in {policy.timeZone} ({formatWeekdayList(policy.openWeekdays)}, {formatTimeLabel(policy.openTime)}–{formatTimeLabel(policy.closeTime)}). Showing {selectedTutor.display_name}&apos;s available {policy.defaultDurationMinutes}-minute times at least {policy.minNoticeMinutes} minutes ahead, up to {policy.maxHorizonDays} days in advance.
            </>
          ) : (
            <>
              Times are in {policy.timeZone}. Choose a tutor first to see their available times.
            </>
          )
        }
      >
        {(fieldProps) => (
          <DateTimePicker
            ref={scheduledAtRef}
            {...fieldProps}
            value={values.scheduledLocalStart}
            onChange={updateScheduledLocalStart}
            policy={policy}
            availability={selectedTutor}
            disabled={!selectedTutor || isSubmitting}
            placeholder={selectedTutor ? "Choose a date and time" : "Choose a tutor first"}
            className="bg-brand-cream/40"
          />
        )}
      </FormField>

      <div className="flex flex-col gap-3 border-t border-brand-line/80 pt-6 sm:flex-row sm:items-center">
        <Button
          type="submit"
          size="lg"
          disabled={isSubmitting || tutors.length === 0}
          className="h-12 w-full px-6 text-base sm:w-auto"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Booking…
            </>
          ) : (
            <>
              <CalendarPlus className="size-4" aria-hidden="true" />
              Book consultation
              <ArrowRight className="size-4" aria-hidden="true" />
            </>
          )}
        </Button>
        <Button
          asChild
          variant="outline"
          size="lg"
          className="h-12 w-full border-brand-navy/15 bg-white sm:w-auto"
        >
          <Link href="/dashboard">Back to dashboard</Link>
        </Button>
      </div>
    </form>
  );
}
