import { describe, expect, it } from "vitest";

import { filterTeamScheduleConsultations } from "@/lib/operations/team-schedule";
import type { ScheduleConsultation } from "@/lib/operations/types";

function consultation(
  id: string,
  status: ScheduleConsultation["status"],
  hasOpenHandoff = false,
): ScheduleConsultation {
  return {
    id,
    student_name: `Student ${id}`,
    reason: null,
    scheduled_at: "2026-12-21T00:00:00.000Z",
    ends_at: "2026-12-21T01:00:00.000Z",
    duration_minutes: 60,
    time_zone: "Australia/Melbourne",
    status,
    has_open_handoff: hasOpenHandoff,
  };
}

const SCHEDULE = [
  consultation("scheduled", "scheduled"),
  consultation("cover", "scheduled", true),
  consultation("completed", "completed"),
  consultation("cancelled", "cancelled"),
  consultation("no-show", "no_show"),
];

describe("filterTeamScheduleConsultations", () => {
  it("returns the original list for the all filter", () => {
    expect(filterTeamScheduleConsultations(SCHEDULE, "all")).toBe(SCHEDULE);
  });

  it("filters by exact status", () => {
    expect(filterTeamScheduleConsultations(SCHEDULE, "scheduled").map((row) => row.id)).toEqual([
      "scheduled",
      "cover",
    ]);
    expect(filterTeamScheduleConsultations(SCHEDULE, "completed").map((row) => row.id)).toEqual([
      "completed",
    ]);
    expect(filterTeamScheduleConsultations(SCHEDULE, "cancelled").map((row) => row.id)).toEqual([
      "cancelled",
    ]);
    expect(filterTeamScheduleConsultations(SCHEDULE, "no_show").map((row) => row.id)).toEqual([
      "no-show",
    ]);
  });

  it("treats needs-cover as open handoffs regardless of status", () => {
    expect(filterTeamScheduleConsultations(SCHEDULE, "cover").map((row) => row.id)).toEqual([
      "cover",
    ]);
    expect(
      filterTeamScheduleConsultations(
        [consultation("completed-cover", "completed", true)],
        "cover",
      ).map((row) => row.id),
    ).toEqual(["completed-cover"]);
  });
});
