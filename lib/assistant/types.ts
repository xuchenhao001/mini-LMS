/** Shared client/server result shapes for the pre-booking assistant. */

export type AssistantMode = "ai" | "fallback";
export type FeedbackRating = "up" | "down";

type ChecklistId = "subject" | "topic" | "goal" | "context";
type ChecklistStatus = "good" | "improve";

export interface ChecklistItem {
  id: ChecklistId;
  status: ChecklistStatus;
  label: string;
  hint?: string;
}

export interface Citation {
  /** 1-based number used for inline `[n]` markers in generated text. */
  number: number;
  slug: string;
  title: string;
  url: string;
  source: string;
  topic: string;
  /** ISO date (YYYY-MM-DD) when the source page was last checked. */
  lastReviewedAt: string;
}

export interface BriefFeedback {
  mode: AssistantMode;
  /** AI restatement; null in fallback mode. */
  summary: string | null;
  suggestions: string[];
  clarifyingQuestions: string[];
  /** Improved draft of the brief (≤ 1000 chars); null when unavailable. */
  draftReason: string | null;
  checklist: ChecklistItem[];
  citations: Citation[];
}

/** One NDJSON line emitted by `POST /api/assistant/brief`. */
export type AssistantStreamEvent =
  | { type: "context"; citations: Citation[]; checklist: ChecklistItem[] }
  | { type: "delta"; text: string }
  | { type: "result"; result: BriefFeedback };
