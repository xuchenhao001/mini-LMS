// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ScheduleCalendar } from "@/components/schedule/schedule-calendar";
import { buildCalendarRange } from "@/lib/scheduling/calendar";
import type { ScheduleConsultation } from "@/lib/operations/types";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const TIME_ZONE = "Australia/Melbourne";
const CONSULTATION: ScheduleConsultation = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  student_name: "Mia Chen",
  reason: "Calculus",
  scheduled_at: "2030-06-14T23:00:00.000Z",
  ends_at: "2030-06-15T00:00:00.000Z",
  duration_minutes: 60,
  time_zone: TIME_ZONE,
  status: "scheduled",
  has_open_handoff: false,
  notes: [],
};
const SECOND_CONSULTATION: ScheduleConsultation = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  student_name: "Leo Williams",
  reason: "UCAT timing",
  // 11:00 am–12:00 pm in Melbourne; crosses the am/pm boundary.
  scheduled_at: "2030-06-15T01:00:00.000Z",
  ends_at: "2030-06-15T02:00:00.000Z",
  duration_minutes: 60,
  time_zone: TIME_ZONE,
  status: "no_show",
  has_open_handoff: true,
  notes: [],
};

describe("ScheduleCalendar", () => {
  it("renders weekly events, availability, leave overlays and period links", () => {
    const onSelect = vi.fn();
    const range = buildCalendarRange("week", "2030-06-15", TIME_ZONE);
    render(
      <ScheduleCalendar
        view="week"
        date="2030-06-15"
        today="2030-06-15"
        range={range}
        basePath="/tutor/schedule"
        timeZone={TIME_ZONE}
        consultations={[CONSULTATION]}
        timeOff={[
          {
            id: "leave-1",
            starts_at: "2030-06-14T14:00:00.000Z",
            ends_at: "2030-06-16T14:00:00.000Z",
            kind: "planned",
            status: "approved",
          },
        ]}
        availability={[{ weekday: 6, start_local: "09:00", end_local: "12:00" }]}
        onSelectConsultation={onSelect}
      />,
    );

    expect(screen.getByText("All times shown in Australia/Melbourne.")).toBeInTheDocument();
    expect(screen.getAllByText("Leave (approved)").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("9:00 am–12:00 pm")).toBeInTheDocument();
    // Dense week tiles use the compact status label rather than the full pill.
    const compactBadge = document.querySelector('[data-variant="compact"]');
    expect(compactBadge).toHaveTextContent("Scheduled");
    expect(screen.getByText("9:00–10:00 am")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Mia Chen/ }));
    expect(onSelect).toHaveBeenCalledWith(CONSULTATION);

    const weekLink = screen.getByRole("link", { name: "week" });
    expect(weekLink).toHaveAttribute("href", expect.stringContaining("view=week"));
    expect(weekLink).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "month" })).toHaveAttribute(
      "href",
      "/tutor/schedule?view=month&date=2030-06-15",
    );
    expect(screen.getByRole("link", { name: "Previous period" })).toHaveAttribute(
      "href",
      "/tutor/schedule?view=week&date=2030-06-08",
    );
    expect(screen.getByRole("link", { name: "Next period" })).toHaveAttribute(
      "href",
      "/tutor/schedule?view=week&date=2030-06-22",
    );
  });

  it("handles multiple sessions, cover, requested leave and unavailable days in one week", () => {
    const onSelect = vi.fn();
    const range = buildCalendarRange("week", "2030-06-15", TIME_ZONE);
    render(
      <ScheduleCalendar
        view="week"
        date="2030-06-15"
        today="2030-06-15"
        range={range}
        basePath="/admin/schedule"
        timeZone={TIME_ZONE}
        consultations={[
          { ...CONSULTATION, tutor_name: "Priya Nair" },
          { ...SECOND_CONSULTATION, tutor_name: "Sam Taylor" },
        ]}
        timeOff={[
          {
            id: "leave-requested",
            starts_at: "2030-06-14T14:00:00.000Z",
            ends_at: "2030-06-16T14:00:00.000Z",
            kind: "planned",
            status: "requested",
          },
        ]}
        availability={[
          { weekday: 6, start_local: "08:00", end_local: "10:00" },
          { weekday: 6, start_local: "12:00", end_local: "14:00" },
        ]}
        onSelectConsultation={onSelect}
      />,
    );

    // Only Saturday has availability; the other six days stay explicit.
    expect(screen.getAllByText("Not available")).toHaveLength(6);
    expect(
      screen.getByText("8:00–10:00 am, 12:00–2:00 pm"),
    ).toBeInTheDocument();
    // The leave spans both weekend days, so each day cell carries the marker.
    expect(screen.getAllByText("Leave (requested)")).toHaveLength(2);
    expect(screen.getAllByText("Today").length).toBeGreaterThanOrEqual(2);

    expect(screen.getByText("9:00–10:00 am")).toBeInTheDocument();
    expect(screen.getByText("11:00 am–12:00 pm")).toBeInTheDocument();
    expect(screen.getByText("Cover")).toBeInTheDocument();
    const compactBadges = Array.from(
      document.querySelectorAll('[data-variant="compact"]'),
    );
    expect(compactBadges).toHaveLength(2);
    expect(compactBadges.map((badge) => badge.textContent)).toEqual([
      "Scheduled",
      "No show",
    ]);

    fireEvent.click(screen.getByRole("button", { name: /Leo Williams/ }));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ ...SECOND_CONSULTATION, tutor_name: "Sam Taylor" }),
    );
  });

  it("renders multi-session and leave counts in month cells with the day agenda", () => {
    const range = buildCalendarRange("month", "2030-06-15", TIME_ZONE);
    render(
      <ScheduleCalendar
        view="month"
        date="2030-06-15"
        today="2030-06-15"
        range={range}
        basePath="/admin/schedule"
        timeZone={TIME_ZONE}
        consultations={[CONSULTATION, SECOND_CONSULTATION]}
        timeOff={[
          {
            id: "leave-1",
            starts_at: "2030-06-14T14:00:00.000Z",
            ends_at: "2030-06-15T14:00:00.000Z",
            kind: "sick",
            status: "approved",
          },
        ]}
        onSelectConsultation={vi.fn()}
      />,
    );

    const selectedDay = screen.getByRole("button", {
      name: "Saturday 15 June 2030, on leave, 2 sessions",
    });
    expect(selectedDay).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Leave")).toBeInTheDocument();
    expect(screen.getByText("2 sessions")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mia Chen/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Leo Williams/ })).toBeInTheDocument();
    expect(screen.getByText("9:00–10:00 am")).toBeInTheDocument();
    expect(screen.getByText("11:00 am–12:00 pm")).toBeInTheDocument();
  });

  it("renders a month grid with session counts and a selectable day agenda", () => {
    const range = buildCalendarRange("month", "2030-06-15", TIME_ZONE);
    render(
      <ScheduleCalendar
        view="month"
        date="2030-06-15"
        today="2030-06-15"
        range={range}
        basePath="/admin/schedule"
        timeZone={TIME_ZONE}
        consultations={[{ ...CONSULTATION, tutor_name: "Priya Nair" }]}
        timeOff={[]}
        onSelectConsultation={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "Saturday 15 June 2030" })).toBeInTheDocument();
    expect(screen.getByText("1 session")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mia Chen/ })).toBeInTheDocument();
    expect(screen.getByText("Priya Nair")).toBeInTheDocument();
    const selectedDayButton = screen.getByRole("button", {
      name: "Saturday 15 June 2030, 1 session",
    });
    expect(selectedDayButton).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(
      screen.getByRole("button", { name: "Sunday 16 June 2030" }),
    );
    expect(screen.getByRole("heading", { name: "Sunday 16 June 2030" })).toBeInTheDocument();
    expect(screen.getByText("Nothing scheduled on this day.")).toBeInTheDocument();
  });
});
