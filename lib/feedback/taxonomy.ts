export const FEEDBACK_OUTCOMES = ["solved", "partly", "not_solved"] as const;

export type FeedbackOutcome = (typeof FEEDBACK_OUTCOMES)[number];

export const FEEDBACK_OUTCOME_LABELS: Record<FeedbackOutcome, string> = {
  solved: "Yes",
  partly: "Partly",
  not_solved: "Not yet",
};

export const FEEDBACK_OUTCOME_CARDS: ReadonlyArray<{
  value: FeedbackOutcome;
  label: string;
  description: string;
}> = [
  {
    value: "solved",
    label: "Yes",
    description: "The problem is solved.",
  },
  {
    value: "partly",
    label: "Partly",
    description: "Useful progress, but something is still missing.",
  },
  {
    value: "not_solved",
    label: "Not yet",
    description: "The problem is still open. It helps us find the next step.",
  },
];

export const FEEDBACK_REASON_CODES = [
  "clear_explanation",
  "practical_steps",
  "answered_questions",
  "felt_heard",
  "not_everything_covered",
  "next_steps_unclear",
  "need_another_session",
  "still_stuck",
  "wrong_issue",
  "explanation_didnt_click",
  "ran_out_of_time",
  "didnt_feel_heard",
  "technical_issue",
] as const;

export type FeedbackReasonCode = (typeof FEEDBACK_REASON_CODES)[number];

export const FEEDBACK_REASON_GROUPS: Record<
  FeedbackOutcome,
  ReadonlyArray<{ code: FeedbackReasonCode; label: string }>
> = {
  solved: [
    { code: "clear_explanation", label: "Clear explanation" },
    { code: "practical_steps", label: "Practical next steps" },
    { code: "answered_questions", label: "Answered my questions" },
    { code: "felt_heard", label: "Felt heard" },
  ],
  partly: [
    { code: "not_everything_covered", label: "Not everything was covered" },
    { code: "next_steps_unclear", label: "Next steps are unclear" },
    { code: "need_another_session", label: "Need another session" },
    { code: "still_stuck", label: "Still stuck on my own" },
  ],
  not_solved: [
    { code: "wrong_issue", label: "Addressed the wrong issue" },
    { code: "explanation_didnt_click", label: "Explanation didn't click" },
    { code: "ran_out_of_time", label: "Ran out of time" },
    { code: "didnt_feel_heard", label: "Didn't feel heard" },
    { code: "technical_issue", label: "Technical issue" },
  ],
};

export const FEEDBACK_REASON_PROMPTS: Record<FeedbackOutcome, string> = {
  solved: "What helped?",
  partly: "What’s still missing?",
  not_solved: "What got in the way?",
};

const REASON_LABELS = new Map<string, string>(
  Object.values(FEEDBACK_REASON_GROUPS)
    .flat()
    .map((reason) => [reason.code, reason.label]),
);

export function feedbackReasonLabel(code: string): string {
  return REASON_LABELS.get(code) ?? code.replaceAll("_", " ");
}

export function feedbackReasonsForOutcome(outcome: FeedbackOutcome) {
  return FEEDBACK_REASON_GROUPS[outcome];
}

export type FollowUpStatus = "open" | "contacted" | "resolved" | "closed";

export const FOLLOW_UP_STATUS_LABELS: Record<FollowUpStatus, string> = {
  open: "Open",
  contacted: "Contacted",
  resolved: "Resolved",
  closed: "Closed",
};

export const STUDENT_FOLLOW_UP_MESSAGES: Record<FollowUpStatus, string> = {
  open: "An admin will reply to your email about this consultation.",
  contacted: "An admin has started following up with you.",
  resolved: "Your follow-up request has been resolved.",
  closed: "This follow-up request is closed.",
};

export const FOLLOW_UP_STATUS_STYLES: Record<FollowUpStatus, string> = {
  open: "bg-white text-brand-navy ring-brand-line",
  contacted: "bg-brand-sand text-brand-navy ring-brand-navy/15",
  resolved: "bg-brand-sky-soft text-brand-navy ring-brand-blue/20",
  closed: "bg-brand-sand text-status-cancelled ring-status-cancelled-ring/60",
};

export const FEEDBACK_RESOLUTION_CODES = [
  "rebooked",
  "answered_by_email",
  "referred",
  "no_response",
  "other",
] as const;

export type FeedbackResolutionCode = (typeof FEEDBACK_RESOLUTION_CODES)[number];

export const FOLLOW_UP_RESOLUTION_LABELS: Record<
  FeedbackResolutionCode,
  string
> = {
  rebooked: "Rebooked",
  answered_by_email: "Answered by email",
  referred: "Referred to a tutor or team",
  no_response: "No response",
  other: "Other",
};

export const FEEDBACK_VIEWS = [
  "help_requested",
  "all",
  "not_solved",
  "flagged",
  "voided",
] as const;

export type FeedbackView = (typeof FEEDBACK_VIEWS)[number];

export const FEEDBACK_VIEW_LABELS: Record<FeedbackView, string> = {
  help_requested: "Help requested",
  all: "All responses",
  not_solved: "Not yet",
  flagged: "Flagged",
  voided: "Voided",
};

export function parseFeedbackView(
  value: string | string[] | undefined,
  fallback: FeedbackView = "help_requested",
): FeedbackView {
  const raw = Array.isArray(value) ? value[0] : value;
  return (FEEDBACK_VIEWS as readonly string[]).includes(raw ?? "")
    ? (raw as FeedbackView)
    : fallback;
}

export const FEEDBACK_PERIOD_OPTIONS = [
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
  { days: 365, label: "Last 12 months" },
] as const;

export const DEFAULT_FEEDBACK_DAYS = 90;

export function parseFeedbackDays(
  value: string | string[] | undefined,
): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number(raw);
  return FEEDBACK_PERIOD_OPTIONS.some((option) => option.days === parsed)
    ? parsed
    : DEFAULT_FEEDBACK_DAYS;
}

export function feedbackPeriodLabel(days: number): string {
  return (
    FEEDBACK_PERIOD_OPTIONS.find((option) => option.days === days)?.label ??
    `Last ${days} days`
  );
}

export const FEEDBACK_MIN_RESPONSES = 5;
export const FEEDBACK_RESPONSE_WINDOW_DAYS = 14;
export const FEEDBACK_COMMENT_MAX_LENGTH = 1000;
export const FEEDBACK_NOTE_MAX_LENGTH = 2000;

export function formatFeedbackPercent(value: number | null): string {
  if (value === null || Number.isNaN(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}%`;
}

export function feedbackOutcomeTone(outcome: FeedbackOutcome): string {
  switch (outcome) {
    case "solved":
      return "bg-brand-sky-soft text-brand-navy ring-brand-blue/20";
    case "partly":
      return "bg-white text-brand-navy ring-brand-navy/15";
    case "not_solved":
      return "bg-brand-sand text-status-cancelled ring-status-cancelled-ring/60";
  }
}
