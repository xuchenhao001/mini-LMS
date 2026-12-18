"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, CalendarPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createConsultationRequest } from "@/lib/consultations/client";
import { dateTimeLocalToIso } from "@/lib/consultations/format";
import {
  MAX_NAME_LENGTH,
  MAX_REASON_LENGTH,
  PAST_SCHEDULE_MESSAGE,
} from "@/lib/consultations/validation";

type FieldKey = "firstName" | "lastName" | "reason" | "scheduledAt";
type FieldErrors = Partial<Record<FieldKey, string>>;

const FIELD_ORDER: FieldKey[] = [
  "firstName",
  "lastName",
  "reason",
  "scheduledAt",
];

const fieldClass =
  "rounded-xl border-brand-navy/15 bg-brand-cream/40 px-3.5 text-base placeholder:text-brand-muted/55 focus-visible:border-brand-blue focus-visible:bg-white";

export function BookingForm({
  defaultFirstName = "",
  defaultLastName = "",
}: {
  defaultFirstName?: string;
  defaultLastName?: string;
}) {
  const router = useRouter();
  const [values, setValues] = useState({
    firstName: defaultFirstName,
    lastName: defaultLastName,
    reason: "",
    scheduledAt: "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const firstNameRef = useRef<HTMLInputElement>(null);
  const lastNameRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const scheduledAtRef = useRef<HTMLInputElement>(null);

  function focusFirstError(nextErrors: FieldErrors) {
    const first = FIELD_ORDER.find((field) => nextErrors[field]);
    if (!first) return;

    const refs = {
      firstName: firstNameRef,
      lastName: lastNameRef,
      reason: reasonRef,
      scheduledAt: scheduledAtRef,
    };
    refs[first].current?.focus();
  }

  function updateField(field: FieldKey, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    if (errors[field]) {
      setErrors((previous) => ({ ...previous, [field]: undefined }));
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
    if (!reason) nextErrors.reason = "Enter a reason for the consultation.";

    let scheduledAt: string | null = null;
    if (!values.scheduledAt) {
      nextErrors.scheduledAt = "Choose a date and time.";
    } else {
      scheduledAt = dateTimeLocalToIso(values.scheduledAt);
      if (!scheduledAt) {
        nextErrors.scheduledAt = "Choose a valid date and time.";
      } else if (Date.parse(scheduledAt) <= Date.now()) {
        nextErrors.scheduledAt = PAST_SCHEDULE_MESSAGE;
      }
    }

    if (Object.keys(nextErrors).length > 0 || !scheduledAt) {
      setErrors(nextErrors);
      setFormError(null);
      focusFirstError(nextErrors);
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    const result = await createConsultationRequest({
      firstName,
      lastName,
      reason,
      scheduledAt,
    });

    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }

      setIsSubmitting(false);
      const serverFieldErrors: FieldErrors = {
        firstName: result.fieldErrors?.firstName?.[0],
        lastName: result.fieldErrors?.lastName?.[0],
        reason: result.fieldErrors?.reason?.[0],
        scheduledAt: result.fieldErrors?.scheduledAt?.[0],
      };
      const hasFieldErrors = Object.values(serverFieldErrors).some(Boolean);

      if (hasFieldErrors) {
        setErrors(serverFieldErrors);
        focusFirstError(serverFieldErrors);
      } else {
        setFormError(result.message);
      }
      return;
    }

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
        <div className="space-y-2">
          <Label
            htmlFor="booking-first-name"
            className="text-sm font-semibold text-brand-navy"
          >
            First name
          </Label>
          <Input
            ref={firstNameRef}
            id="booking-first-name"
            name="firstName"
            type="text"
            autoComplete="given-name"
            placeholder="Mia"
            maxLength={MAX_NAME_LENGTH}
            value={values.firstName}
            onChange={(event) => updateField("firstName", event.target.value)}
            aria-invalid={Boolean(errors.firstName)}
            aria-describedby={
              errors.firstName ? "booking-first-name-error" : undefined
            }
            className={`${fieldClass} h-12`}
          />
          {errors.firstName ? (
            <p
              id="booking-first-name-error"
              className="text-sm font-medium text-destructive"
            >
              {errors.firstName}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label
            htmlFor="booking-last-name"
            className="text-sm font-semibold text-brand-navy"
          >
            Last name
          </Label>
          <Input
            ref={lastNameRef}
            id="booking-last-name"
            name="lastName"
            type="text"
            autoComplete="family-name"
            placeholder="Chen"
            maxLength={MAX_NAME_LENGTH}
            value={values.lastName}
            onChange={(event) => updateField("lastName", event.target.value)}
            aria-invalid={Boolean(errors.lastName)}
            aria-describedby={
              errors.lastName ? "booking-last-name-error" : undefined
            }
            className={`${fieldClass} h-12`}
          />
          {errors.lastName ? (
            <p
              id="booking-last-name-error"
              className="text-sm font-medium text-destructive"
            >
              {errors.lastName}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-2">
        <Label
          htmlFor="booking-reason"
          className="text-sm font-semibold text-brand-navy"
        >
          Reason for consultation
        </Label>
        <Textarea
          ref={reasonRef}
          id="booking-reason"
          name="reason"
          rows={4}
          placeholder="What would you like help with? For example, Maths Methods 1/2 calculus or UCAT timing."
          maxLength={MAX_REASON_LENGTH}
          value={values.reason}
          onChange={(event) => updateField("reason", event.target.value)}
          aria-invalid={Boolean(errors.reason)}
          aria-describedby={
            errors.reason
              ? "booking-reason-error"
              : "booking-reason-hint"
          }
          className={`${fieldClass} min-h-32 resize-y py-3 leading-relaxed`}
        />
        {errors.reason ? (
          <p
            id="booking-reason-error"
            className="text-sm font-medium text-destructive"
          >
            {errors.reason}
          </p>
        ) : (
          <p
            id="booking-reason-hint"
            className="text-xs leading-relaxed text-brand-muted"
          >
            Keep it short and specific so your tutor can prepare.
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label
          htmlFor="booking-scheduled-at"
          className="text-sm font-semibold text-brand-navy"
        >
          Date and time
        </Label>
        <Input
          ref={scheduledAtRef}
          id="booking-scheduled-at"
          name="scheduledAt"
          type="datetime-local"
          value={values.scheduledAt}
          onChange={(event) => updateField("scheduledAt", event.target.value)}
          aria-invalid={Boolean(errors.scheduledAt)}
          aria-describedby={
            errors.scheduledAt
              ? "booking-scheduled-at-error"
              : "booking-scheduled-at-hint"
          }
          className={`${fieldClass} h-12`}
        />
        {errors.scheduledAt ? (
          <p
            id="booking-scheduled-at-error"
            className="text-sm font-medium text-destructive"
          >
            {errors.scheduledAt}
          </p>
        ) : (
          <p
            id="booking-scheduled-at-hint"
            className="text-xs leading-relaxed text-brand-muted"
          >
            Shown in your local time zone. Choose a time in the future.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-brand-line/80 pt-6 sm:flex-row sm:items-center">
        <Button
          type="submit"
          size="lg"
          disabled={isSubmitting}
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
