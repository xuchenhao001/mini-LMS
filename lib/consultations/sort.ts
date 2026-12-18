import type { Consultation } from "@/lib/consultations/types";

/**
 * Student dashboard ordering:
 *   1. Active scheduled consultations first, soonest first.
 *   2. Everything else (completed + cancelled) after, most recent first.
 *
 * Does not mutate the input array.
 */
export function sortStudentConsultations(
  consultations: readonly Consultation[],
): Consultation[] {
  return [...consultations].sort((a, b) => {
    const aScheduled = a.status === "scheduled";
    const bScheduled = b.status === "scheduled";

    if (aScheduled !== bScheduled) return aScheduled ? -1 : 1;

    const aTime = Date.parse(a.scheduled_at);
    const bTime = Date.parse(b.scheduled_at);
    return aScheduled ? aTime - bTime : bTime - aTime;
  });
}

export function countByStatus(consultations: readonly Consultation[]): {
  total: number;
  scheduled: number;
  completed: number;
  cancelled: number;
} {
  let scheduled = 0;
  let completed = 0;
  let cancelled = 0;

  for (const consultation of consultations) {
    if (consultation.status === "scheduled") scheduled += 1;
    else if (consultation.status === "completed") completed += 1;
    else cancelled += 1;
  }

  return { total: consultations.length, scheduled, completed, cancelled };
}
