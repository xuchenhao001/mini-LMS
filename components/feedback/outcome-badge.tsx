import { CircleCheck, CircleDashed, CircleHelp } from "lucide-react";

import {
  FEEDBACK_OUTCOME_LABELS,
  feedbackOutcomeTone,
  type FeedbackOutcome,
} from "@/lib/feedback/taxonomy";
import { cn } from "@/lib/utils";

const OUTCOME_ICONS = {
  solved: CircleCheck,
  partly: CircleDashed,
  not_solved: CircleHelp,
} as const;

export function FeedbackOutcomeBadge({
  outcome,
  className,
}: {
  outcome: FeedbackOutcome;
  className?: string;
}) {
  const Icon = OUTCOME_ICONS[outcome];
  return (
    <span
      data-outcome={outcome}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-none font-bold whitespace-nowrap ring-1 ring-inset",
        feedbackOutcomeTone(outcome),
        className,
      )}
    >
      <Icon className="size-3.5" strokeWidth={2.3} aria-hidden="true" />
      {FEEDBACK_OUTCOME_LABELS[outcome]}
    </span>
  );
}
