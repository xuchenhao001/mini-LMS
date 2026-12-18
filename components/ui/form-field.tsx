"use client";

import type { ReactNode } from "react";

import { Field, FieldLabel } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** Shared Contour styling for single-line controls and pickers. */
export const fieldControlClass =
  "h-12 rounded-xl border-brand-navy/15 bg-brand-cream/40 px-3.5 text-base text-brand-navy placeholder:text-brand-muted/55 focus-visible:border-brand-blue focus-visible:bg-white";

export const fieldTextareaClass =
  "min-h-32 rounded-xl border-brand-navy/15 bg-brand-cream/40 px-3.5 py-3 text-base leading-relaxed text-brand-navy placeholder:text-brand-muted/55 focus-visible:border-brand-blue focus-visible:bg-white";

export type FieldControlProps = {
  id: string;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
  "aria-labelledby": string;
};

type FormFieldProps = {
  id: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  className?: string;
  children: (controlProps: FieldControlProps) => ReactNode;
};

/**
 * Shared label + control + hint/error slot with consistent id wiring for
 * `aria-describedby` and `aria-invalid`. Used by auth, booking and reschedule
 * forms so field markup, spacing and accessibility stay identical.
 */
export function FormField({
  id,
  label,
  error,
  hint,
  className,
  children,
}: FormFieldProps) {
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <Field
      data-invalid={Boolean(error)}
      className={cn("gap-2", className)}
      role="group"
    >
      <FieldLabel
        id={labelId}
        htmlFor={id}
        className="text-sm font-semibold text-brand-navy"
      >
        {label}
      </FieldLabel>
      {children({
        id,
        "aria-invalid": Boolean(error),
        "aria-describedby": describedBy,
        "aria-labelledby": labelId,
      })}
      {error ? (
        <p id={errorId} className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs leading-relaxed text-brand-muted">
          {hint}
        </p>
      ) : null}
    </Field>
  );
}
