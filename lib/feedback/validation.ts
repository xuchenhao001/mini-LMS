import { z } from "zod";

import {
  FEEDBACK_COMMENT_MAX_LENGTH,
  FEEDBACK_NOTE_MAX_LENGTH,
  FEEDBACK_OUTCOMES,
  FEEDBACK_REASON_CODES,
  FEEDBACK_REASON_GROUPS,
  FEEDBACK_RESOLUTION_CODES,
} from "@/lib/feedback/taxonomy";

z.config({ jitless: true });

const feedbackOutcomeSchema = z.enum(FEEDBACK_OUTCOMES, {
  error: "Choose Yes, Partly or Not yet.",
});

const feedbackReasonCodeSchema = z.enum(FEEDBACK_REASON_CODES);

const feedbackResolutionCodeSchema = z.enum(FEEDBACK_RESOLUTION_CODES, {
  error: "Choose how this follow-up was resolved.",
});

const reasonCodesSchema = z
  .array(feedbackReasonCodeSchema)
  .max(4, "Choose up to 4 reasons.");

export const saveFeedbackSchema = z
  .object({
    outcome: feedbackOutcomeSchema,
    reasonCodes: reasonCodesSchema.default([]),
    comment: z
      .string()
      .trim()
      .max(
        FEEDBACK_COMMENT_MAX_LENGTH,
        `Keep your comment to ${FEEDBACK_COMMENT_MAX_LENGTH.toLocaleString("en-AU")} characters or fewer.`,
      )
      .optional(),
    followUpRequested: z.boolean().default(false),
  })
  .strict()
  .superRefine((value, context) => {
    const allowed = new Set(
      FEEDBACK_REASON_GROUPS[value.outcome].map((reason) => reason.code),
    );

    const invalid = value.reasonCodes.find((code) => !allowed.has(code));
    if (invalid) {
      context.addIssue({
        code: "custom",
        message: "Choose reasons that match your answer.",
        path: ["reasonCodes"],
      });
    }

    // Follow-up with a solved answer is rejected by save_consultation_feedback
    // for new responses. Edits keep an already-contacted case open, so the
    // database decides with the current follow-up state in hand.
  });

export type SaveFeedbackInput = z.input<typeof saveFeedbackSchema>;

const shortReasonSchema = z
  .string()
  .trim()
  .min(3, "Give a short reason (at least 3 characters).")
  .max(300, "Keep the reason to 300 characters or fewer.");

const optionalInternalNoteSchema = z
  .string()
  .trim()
  .max(1000, "Keep the note to 1,000 characters or fewer.")
  .optional();

export const feedbackTriageActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim") }).strict(),
  z
    .object({
      action: z.literal("contacted"),
      note: optionalInternalNoteSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("resolve"),
      resolutionCode: feedbackResolutionCodeSchema,
      note: optionalInternalNoteSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("close"),
      resolutionCode: feedbackResolutionCodeSchema.optional(),
      note: optionalInternalNoteSchema,
    })
    .strict()
    .refine(
      (value) =>
        Boolean(value.resolutionCode) || Boolean(value.note && value.note.length > 0),
      {
        error: "Add a note or choose a resolution before closing.",
        path: ["note"],
      },
    ),
  z
    .object({
      action: z.literal("add_note"),
      body: z
        .string()
        .trim()
        .min(1, "Write a note first.")
        .max(
          FEEDBACK_NOTE_MAX_LENGTH,
          `Keep the note to ${FEEDBACK_NOTE_MAX_LENGTH.toLocaleString("en-AU")} characters or fewer.`,
        ),
    })
    .strict(),
  z
    .object({
      action: z.literal("flag"),
      reason: shortReasonSchema,
    })
    .strict(),
  z.object({ action: z.literal("unflag") }).strict(),
  z
    .object({
      action: z.literal("void"),
      reason: shortReasonSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("reveal"),
      reason: shortReasonSchema,
    })
    .strict(),
]);

export type FeedbackTriageAction = z.input<typeof feedbackTriageActionSchema>;
