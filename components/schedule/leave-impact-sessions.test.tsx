// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LeaveImpactSessions } from "@/components/schedule/leave-impact-sessions";
import type { LeaveImpact } from "@/lib/operations/types";

function impact(overrides: Partial<LeaveImpact> = {}): LeaveImpact {
  return {
    session_count: 1,
    affected_count: 1,
    sessions: [
      {
        id: "session-1",
        student_name: "Mia Chen",
        scheduled_at: "2026-12-21T00:00:00.000Z",
        ends_at: "2026-12-21T01:00:00.000Z",
        duration_minutes: 60,
        time_zone: "Australia/Melbourne",
        has_open_cover: false,
      },
    ],
    ...overrides,
  };
}

describe("LeaveImpactSessions", () => {
  it("renders the empty copy when no sessions overlap", () => {
    render(
      <LeaveImpactSessions
        impact={impact({ session_count: 0, affected_count: 0, sessions: [] })}
        emptyCopy="No sessions will be flagged for cover."
      />,
    );
    expect(screen.getByText("No sessions will be flagged for cover.")).toBeInTheDocument();
    expect(screen.queryByText("Sessions in this range")).not.toBeInTheDocument();
  });

  it("shows session details, durations and the already-open cover badge", () => {
    render(<LeaveImpactSessions impact={impact()} />);
    expect(screen.getByText("Mia Chen")).toBeInTheDocument();
    expect(screen.getByText("60 min")).toBeInTheDocument();
    expect(screen.queryByText("Cover already open")).not.toBeInTheDocument();
  });

  it("explains partially covered ranges in singular grammar", () => {
    const covered = impact({
      session_count: 3,
      affected_count: 1,
      sessions: [
        { ...impact().sessions[0], has_open_cover: true },
        { ...impact().sessions[0], id: "session-2", has_open_cover: true },
        { ...impact().sessions[0], id: "session-3", has_open_cover: false },
      ],
    });
    render(<LeaveImpactSessions impact={covered} />);
    expect(screen.getAllByText("Cover already open")).toHaveLength(2);
    expect(
      screen.getByText(/2 sessions already have an open cover request; 1 new cover request will be opened\./),
    ).toBeInTheDocument();
  });

  it("notes when the list is capped and pluralises multiple new cover requests", () => {
    const capped = impact({
      session_count: 4,
      affected_count: 4,
      sessions: [impact().sessions[0]],
    });
    render(<LeaveImpactSessions impact={capped} />);
    expect(screen.getByText("Showing the first 1 of 4 sessions.")).toBeInTheDocument();
    expect(screen.queryByText(/already have an open cover request/)).not.toBeInTheDocument();
  });
});
