import { z } from "zod";

export const MAX_NAME_LENGTH = 80;
export const MAX_REASON_LENGTH = 1000;

const firstNameSchema = z
  .string({ error: "Enter a first name." })
  .trim()
  .min(1, "Enter a first name.")
  .max(MAX_NAME_LENGTH, `First name must be ${MAX_NAME_LENGTH} characters or fewer.`);

const lastNameSchema = z
  .string({ error: "Enter a last name." })
  .trim()
  .min(1, "Enter a last name.")
  .max(MAX_NAME_LENGTH, `Last name must be ${MAX_NAME_LENGTH} characters or fewer.`);

const reasonSchema = z
  .string({ error: "Enter a reason for the consultation." })
  .trim()
  .min(1, "Enter a reason for the consultation.")
  .max(MAX_REASON_LENGTH, `Reason must be ${MAX_REASON_LENGTH} characters or fewer.`);

/**
 * Accepts an ISO 8601 instant with an explicit UTC designator or offset and
 * normalises it to UTC. A bare local string like "2026-12-20T16:30" is
 * rejected because its timezone would be ambiguous on the server.
 */
const scheduledAtSchema = z
  .iso
  .datetime({
    offset: true,
    error: "Choose a valid date and time.",
  })
  .transform((value) => new Date(value).toISOString());

const statusSchema = z.enum(["scheduled", "completed", "cancelled"], {
  error: "Choose a valid consultation status.",
});

export const createConsultationSchema = z
  .object({
    firstName: firstNameSchema,
    lastName: lastNameSchema,
    reason: reasonSchema,
    scheduledAt: scheduledAtSchema,
  })
  .strict();

export const updateConsultationSchema = z
  .object({
    scheduledAt: scheduledAtSchema.optional(),
    status: statusSchema.optional(),
  })
  .strict()
  .refine(
    (value) => (value.scheduledAt === undefined) !== (value.status === undefined),
    {
      message: "Send either scheduledAt or status.",
      path: ["scheduledAt"],
    },
  );

export type CreateConsultationInput = z.infer<typeof createConsultationSchema>;
export type UpdateConsultationInput = z.infer<typeof updateConsultationSchema>;

export const idParamSchema = z.uuid({ error: "Consultation not found." });

export const PAST_SCHEDULE_MESSAGE = "Choose a date and time in the future.";

/** True when the instant is strictly after `now` (milliseconds since epoch). */
export function isFutureInstant(
  isoScheduledAt: string,
  now: number = Date.now(),
): boolean {
  return Date.parse(isoScheduledAt) > now;
}

export function zodFieldErrors(
  error: z.ZodError,
): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    (fieldErrors[key] ??= []).push(issue.message);
  }

  return fieldErrors;
}

export function firstFieldError(
  fieldErrors: Record<string, string[]> | undefined,
  field: string,
): string | undefined {
  return fieldErrors?.[field]?.[0];
}
