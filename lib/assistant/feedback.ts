import { z } from "zod";

import { MAX_REASON_LENGTH } from "@/lib/consultations/validation";
import type {
  BriefFeedback,
  ChecklistItem,
  Citation,
} from "./types";

/**
 * Validation and cleanup of the model's structured response. The model output
 * is untrusted: anything that does not match the schema becomes a null result
 * and the route falls back to the deterministic checklist + official sources.
 */

export const MAX_SUGGESTIONS = 4;
export const MAX_CLARIFYING_QUESTIONS = 3;

const modelFeedbackSchema = z.object({
  summary: z.string(),
  suggestions: z.array(z.string()),
  clarifyingQuestions: z.array(z.string()),
  draftReason: z.string(),
});

export interface ModelFeedback {
  summary: string;
  suggestions: string[];
  clarifyingQuestions: string[];
  draftReason: string | null;
}

/** Removes Markdown emphasis, links and bare URLs from single-line text. */
export function cleanModelText(value: string): string {
  return value
    .normalize("NFC")
    .replace(/\[([^\]]+)\]\((?:https?:\/\/)[^)]*\)/gi, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
}

function cleanListItem(value: string): string {
  return cleanModelText(
    value
      .replace(/^\s*(?:[-–—*•]|\d+[.)])\s+/, "")
      .replace(/^["'“”]+|["'“”]+$/g, ""),
  );
}

/** Trims to at most `max` characters without cutting a word in half. */
export function truncateAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const sliced = text.slice(0, max);
  const lastBreak = Math.max(sliced.lastIndexOf(" "), sliced.lastIndexOf("\n"));
  const base =
    lastBreak >= Math.floor(max * 0.6) ? sliced.slice(0, lastBreak) : sliced;
  return base.replace(/[\s,;:\-–—]+$/, "").trimEnd();
}

function cleanDraftReason(value: string): string | null {
  const cleaned = value
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/\[([^\]]+)\]\((?:https?:\/\/)[^)]*\)/gi, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .split("\n")
    .map((line) =>
      line
        .replace(/\*\*|__|`/g, "")
        .replace(/[ \t]+/g, " ")
        .trim(),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!cleaned) return null;
  return truncateAtWord(cleaned, MAX_REASON_LENGTH);
}

/**
 * Finds the first balanced JSON object in raw model text (which may be wrapped
 * in a Markdown code fence or surrounded by commentary).
 */
function extractJsonObject(raw: string): unknown {
  const start = raw.indexOf("{");
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < raw.length; index += 1) {
    const char = raw[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(raw.slice(start, index + 1));
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}

export function parseModelFeedback(raw: string): ModelFeedback | null {
  const parsed = extractJsonObject(raw);
  if (parsed === null) return null;

  const result = modelFeedbackSchema.safeParse(parsed);
  if (!result.success) return null;

  const summary = cleanModelText(result.data.summary);
  if (!summary) return null;

  const suggestions = result.data.suggestions
    .map(cleanListItem)
    .filter(Boolean)
    .slice(0, MAX_SUGGESTIONS)
    .map((item) => truncateAtWord(item, 140));

  const clarifyingQuestions = result.data.clarifyingQuestions
    .map(cleanListItem)
    .filter(Boolean)
    .slice(0, MAX_CLARIFYING_QUESTIONS)
    .map((item) => truncateAtWord(item, 160));

  return {
    summary: truncateAtWord(summary, 600),
    suggestions,
    clarifyingQuestions,
    draftReason: cleanDraftReason(result.data.draftReason),
  };
}

export function buildAiFeedback(
  model: ModelFeedback,
  checklist: ChecklistItem[],
  citations: Citation[],
): BriefFeedback {
  return {
    mode: "ai",
    summary: model.summary,
    suggestions: model.suggestions,
    clarifyingQuestions: model.clarifyingQuestions,
    draftReason: model.draftReason,
    checklist,
    citations,
  };
}

export function buildFallbackFeedback(
  checklist: ChecklistItem[],
  citations: Citation[],
): BriefFeedback {
  return {
    mode: "fallback",
    summary: null,
    suggestions: [],
    clarifyingQuestions: [],
    draftReason: null,
    checklist,
    citations,
  };
}
