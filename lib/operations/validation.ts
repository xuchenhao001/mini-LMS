import { z } from "zod";

z.config({ jitless: true });

export const uuidSchema = z.uuid({ error: "Invalid identifier." });

const isoInstantSchema = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    error: "Invalid date and time.",
  });

const noteSchema = z
  .string()
  .trim()
  .max(500, "Keep the note to 500 characters or fewer.");

const weekdaySchema = z.coerce
  .number({ error: "Choose a valid weekday." })
  .int("Choose a valid weekday.")
  .min(1, "Choose a valid weekday.")
  .max(7, "Choose a valid weekday.");

const localTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM times.");

export const availabilityRulesSchema = z
  .array(
    z
      .object({
        weekday: weekdaySchema,
        start_local: localTimeSchema,
        end_local: localTimeSchema,
      })
      .strict()
      .refine((rule) => rule.start_local < rule.end_local, {
        error: "Each window must end after it starts.",
        path: ["end_local"],
      }),
  )
  .max(28, "Add 28 or fewer availability windows.");

export const replaceAvailabilitySchema = z
  .object({ rules: availabilityRulesSchema })
  .strict();

export const leaveKindSchema = z.enum(["planned", "sick", "other"], {
  error: "Choose planned, sick or other leave.",
});

export const requestLeaveSchema = z
  .object({
    startsAt: isoInstantSchema,
    endsAt: isoInstantSchema,
    kind: leaveKindSchema,
    note: noteSchema.optional(),
  })
  .strict()
  .refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), {
    error: "Leave must end after it starts.",
    path: ["endsAt"],
  });

export const adminCreateLeaveSchema = z
  .object({
    tutorId: uuidSchema,
    startsAt: isoInstantSchema,
    endsAt: isoInstantSchema,
    kind: leaveKindSchema,
    note: noteSchema.optional(),
  })
  .strict()
  .refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), {
    error: "Leave must end after it starts.",
    path: ["endsAt"],
  });

export const reviewLeaveSchema = z
  .object({
    decision: z.enum(["approved", "declined"], {
      error: "Choose approved or declined.",
    }),
    note: noteSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.decision === "declined" && !value.note) {
      context.addIssue({
        code: "custom",
        message: "Add a reason for declining leave.",
        path: ["note"],
      });
    }
  });

export const tutorConsultationActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("outcome"),
      status: z.enum(["completed", "no_show", "cancelled"], {
        error: "Choose completed, no show or cancelled.",
      }),
    })
    .strict(),
  z
    .object({
      action: z.literal("request_cover"),
      note: noteSchema.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("add_note"),
      body: z
        .string()
        .trim()
        .min(1, "Write a note.")
        .max(4000, "Note must be 4000 characters or fewer."),
    })
    .strict(),
]);

export const reassignConsultationSchema = z
  .object({
    tutorId: uuidSchema,
    reason: noteSchema.optional(),
  })
  .strict();

const weekdaysSchema = z
  .array(z.number().int().min(1).max(7))
  .min(1, "Choose at least one open day.")
  .max(7)
  .refine((days) => new Set(days).size === days.length, {
    error: "Choose each weekday once.",
  });

export const updateSchedulingSettingsSchema = z
  .object({
    timeZone: z.string().min(1).max(64),
    openTime: localTimeSchema,
    closeTime: localTimeSchema,
    openWeekdays: weekdaysSchema,
    minNoticeMinutes: z.coerce.number().int().min(0).max(10080),
    maxHorizonDays: z.coerce.number().int().min(1).max(365),
    defaultDurationMinutes: z.coerce.number().int().min(15).max(480),
    minDurationMinutes: z.coerce.number().int().min(15).max(480),
    maxDurationMinutes: z.coerce.number().int().min(15).max(480),
    slotStepMinutes: z.coerce.number().int().min(5).max(60),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.openTime >= value.closeTime) {
      context.addIssue({
        code: "custom",
        message: "Closing time must be after opening time.",
        path: ["closeTime"],
      });
    }
    if (
      value.defaultDurationMinutes < value.minDurationMinutes ||
      value.defaultDurationMinutes > value.maxDurationMinutes
    ) {
      context.addIssue({
        code: "custom",
        message: "Default duration must be within the minimum and maximum duration.",
        path: ["defaultDurationMinutes"],
      });
    }
    if (value.minDurationMinutes > value.maxDurationMinutes) {
      context.addIssue({
        code: "custom",
        message: "Minimum duration must not exceed maximum duration.",
        path: ["maxDurationMinutes"],
      });
    }
  });

export const peopleActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("grant_role"), userId: uuidSchema, role: z.string().min(1).max(40) }).strict(),
  z.object({ action: z.literal("revoke_role"), userId: uuidSchema, role: z.string().min(1).max(40) }).strict(),
  z.object({ action: z.literal("set_tutor_active"), userId: uuidSchema, active: z.boolean() }).strict(),
  z.object({ action: z.literal("set_display_name"), userId: uuidSchema, displayName: z.string().trim().min(1).max(120) }).strict(),
]);
