export type ConsultationSummaryKey =
  | "scheduled"
  | "completed"
  | "cancelled"
  | "no_show"
  | "total";

export type SummaryCounts = {
  scheduled: number;
  completed: number;
  cancelled: number;
  no_show: number;
  total: number;
};

export const CONSULTATION_SUMMARY_META: Record<
  ConsultationSummaryKey,
  { label: string; note: string }
> = {
  scheduled: {
    label: "Scheduled",
    note: "Still to come or waiting to be marked complete.",
  },
  completed: {
    label: "Completed",
    note: "Marked as done by your tutor.",
  },
  cancelled: {
    label: "Cancelled",
    note: "Cancelled before the session and kept for history.",
  },
  no_show: {
    label: "No show",
    note: "Recorded by your tutor if the session did not go ahead.",
  },
  total: {
    label: "Total bookings",
    note: "Includes cancelled and closed consultations kept for history.",
  },
};

/** Canonical tile order for the student dashboard and the landing preview. */
export const STUDENT_SUMMARY_ORDER: readonly ConsultationSummaryKey[] = [
  "scheduled",
  "completed",
  "cancelled",
  "no_show",
  "total",
];

/** Canonical order for the admin register's clickable status filters. */
export const ADMIN_SUMMARY_ORDER: readonly ConsultationSummaryKey[] = [
  "total",
  "scheduled",
  "completed",
  "cancelled",
  "no_show",
];

/**
 * Typed sample summary for the public hero preview. It deliberately reconciles:
 * scheduled + completed + cancelled + no_show === total.
 */
export const HERO_SUMMARY_FIXTURE: SummaryCounts = {
  scheduled: 2,
  completed: 1,
  cancelled: 1,
  no_show: 0,
  total: 4,
};

export function summaryTotal(candidate: Omit<SummaryCounts, "total">): number {
  return (
    candidate.scheduled +
    candidate.completed +
    candidate.cancelled +
    candidate.no_show
  );
}

export function summaryReconciles(counts: SummaryCounts): boolean {
  return summaryTotal(counts) === counts.total;
}
