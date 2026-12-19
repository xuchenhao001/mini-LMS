import type { LeaveKind, LeaveStatus } from "@/lib/operations/types";

export const LEAVE_KIND_LABELS: Record<LeaveKind, string> = {
  planned: "Planned leave",
  sick: "Sick leave",
  other: "Other leave",
};

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  requested: "Pending",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
};

export const LEAVE_STATUS_STYLES: Record<LeaveStatus, string> = {
  requested: "bg-amber-50 text-amber-800 ring-amber-200",
  approved: "bg-brand-sky-soft text-brand-navy ring-brand-blue/20",
  declined: "bg-brand-sand text-status-cancelled ring-status-cancelled-ring/40",
  cancelled: "bg-brand-sand text-brand-muted ring-brand-line",
};

export const TEAM_SCHEDULE_STATUS_FILTERS = [
  "all",
  "scheduled",
  "completed",
  "cancelled",
  "no_show",
  "cover",
] as const;

export type TeamScheduleStatusFilter =
  (typeof TEAM_SCHEDULE_STATUS_FILTERS)[number];

export const TEAM_SCHEDULE_STATUS_LABELS: Record<
  TeamScheduleStatusFilter,
  string
> = {
  all: "All statuses",
  scheduled: "Scheduled",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No show",
  cover: "Needs cover",
};
