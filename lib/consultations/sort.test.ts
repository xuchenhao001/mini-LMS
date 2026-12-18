import { describe, expect, it } from "vitest";

import { countByStatus, sortStudentConsultations } from "@/lib/consultations/sort";
import type { Consultation } from "@/lib/consultations/types";

function makeConsultation(
  id: string,
  status: Consultation["status"],
  scheduledAt: string,
): Consultation {
  return {
    id,
    student_id: "11111111-1111-4111-8111-111111111111",
    first_name: "Mia",
    last_name: "Chen",
    reason: `Reason ${id}`,
    scheduled_at: scheduledAt,
    status,
    created_at: "2030-01-01T00:00:00.000Z",
    updated_at: "2030-01-01T00:00:00.000Z",
  };
}

describe("sortStudentConsultations", () => {
  it("puts scheduled consultations first (soonest first), then history newest first", () => {
    const rows = [
      makeConsultation("past-completed", "completed", "2030-05-01T10:00:00.000Z"),
      makeConsultation("later-scheduled", "scheduled", "2030-07-01T10:00:00.000Z"),
      makeConsultation("cancelled", "cancelled", "2030-06-20T10:00:00.000Z"),
      makeConsultation("soon-scheduled", "scheduled", "2030-06-10T10:00:00.000Z"),
      makeConsultation("recent-completed", "completed", "2030-06-01T10:00:00.000Z"),
    ];

    const sorted = sortStudentConsultations(rows);

    expect(sorted.map((row) => row.id)).toEqual([
      "soon-scheduled",
      "later-scheduled",
      "cancelled",
      "recent-completed",
      "past-completed",
    ]);
  });

  it("does not mutate its input", () => {
    const rows = [
      makeConsultation("b", "scheduled", "2030-07-01T10:00:00.000Z"),
      makeConsultation("a", "scheduled", "2030-06-01T10:00:00.000Z"),
    ];
    const originalOrder = rows.map((row) => row.id);

    sortStudentConsultations(rows);

    expect(rows.map((row) => row.id)).toEqual(originalOrder);
  });
});

describe("countByStatus", () => {
  it("counts each status and the total", () => {
    const rows = [
      makeConsultation("1", "scheduled", "2030-06-01T10:00:00.000Z"),
      makeConsultation("2", "scheduled", "2030-06-02T10:00:00.000Z"),
      makeConsultation("3", "completed", "2030-06-03T10:00:00.000Z"),
      makeConsultation("4", "cancelled", "2030-06-04T10:00:00.000Z"),
    ];

    expect(countByStatus(rows)).toEqual({
      total: 4,
      scheduled: 2,
      completed: 1,
      cancelled: 1,
    });
    expect(countByStatus([])).toEqual({
      total: 0,
      scheduled: 0,
      completed: 0,
      cancelled: 0,
    });
  });
});
