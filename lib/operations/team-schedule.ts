import type { TeamScheduleStatusFilter } from "@/lib/operations/labels";
import type { ScheduleConsultation } from "@/lib/operations/types";

/** Applies the team schedule's single status filter without mutating input. */
export function filterTeamScheduleConsultations(
  consultations: ScheduleConsultation[],
  filter: TeamScheduleStatusFilter,
): ScheduleConsultation[] {
  if (filter === "all") return consultations;
  if (filter === "cover") {
    return consultations.filter((consultation) => consultation.has_open_handoff);
  }
  return consultations.filter((consultation) => consultation.status === filter);
}
