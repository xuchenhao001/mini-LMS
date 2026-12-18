import { z } from "zod";

// Importing the consultations validation module also applies its global
// `z.config({ jitless: true })` setting for strict CSP compatibility.
import { MAX_REASON_LENGTH } from "@/lib/consultations/validation";

export const MIN_BRIEF_LENGTH = 3;

const KNOWLEDGE_DOC_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Body for `POST /api/assistant/brief` (strict: unknown fields are rejected). */
export const assistantBriefSchema = z
  .object({
    brief: z
      .string({ error: "Describe what you'd like help with first." })
      .trim()
      .min(
        MIN_BRIEF_LENGTH,
        "Add a few more words about what you need help with.",
      )
      .max(
        MAX_REASON_LENGTH,
        `Keep your brief to ${MAX_REASON_LENGTH} characters or fewer.`,
      ),
  })
  .strict();

/** Body for `POST /api/assistant/feedback` (strict). */
export const assistantFeedbackSchema = z
  .object({
    rating: z.enum(["up", "down"], { error: "Choose a rating." }),
    mode: z.enum(["ai", "fallback"], {
      error: "Choose a valid response mode.",
    }),
    citationSlugs: z
      .array(
        z
          .string()
          .max(80, "Choose a valid source.")
          .regex(KNOWLEDGE_DOC_SLUG_PATTERN, "Choose a valid source."),
        { error: "Choose valid sources." },
      )
      .max(10, "Too many sources.")
      .default([]),
  })
  .strict();
