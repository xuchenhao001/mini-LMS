// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RecordLeaveSheet } from "@/components/schedule/record-leave-sheet";
import { DEFAULT_SCHEDULING_POLICY } from "@/lib/scheduling/policy";
import type { LeaveImpact, TutorSummary } from "@/lib/operations/types";

const { replaceMock, refreshMock, pushMock, toastSuccessMock, createLeaveMock, impactMock } =
  vi.hoisted(() => ({
    replaceMock: vi.fn(),
    refreshMock: vi.fn(),
    pushMock: vi.fn(),
    toastSuccessMock: vi.fn(),
    createLeaveMock: vi.fn(),
    impactMock: vi.fn(),
  }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, refresh: refreshMock, push: pushMock }),
}));
vi.mock("sonner", () => ({
  toast: { success: toastSuccessMock, error: vi.fn() },
}));
vi.mock("@/lib/operations/client", () => ({
  adminCreateLeaveRequest: (...args: unknown[]) => createLeaveMock(...args),
  leaveImpactRequest: (...args: unknown[]) => impactMock(...args),
}));

const TUTORS: TutorSummary[] = [
  { id: "tutor-1", display_name: "Priya Nair", is_active: true },
  { id: "tutor-2", display_name: "Sam Taylor", is_active: false },
];

const IMPACT: LeaveImpact = {
  session_count: 1,
  affected_count: 1,
  sessions: [
    {
      id: "session-1",
      student_name: "Mia Chen",
      scheduled_at: "2026-12-22T05:30:00.000Z",
      ends_at: "2026-12-22T06:30:00.000Z",
      duration_minutes: 60,
      time_zone: "Australia/Melbourne",
      has_open_cover: false,
    },
  ],
};

function renderSheet() {
  return render(
    <RecordLeaveSheet
      open
      closeHref="/admin/leave?tab=upcoming&page=2"
      policy={DEFAULT_SCHEDULING_POLICY}
      tutors={TUTORS}
      today="2026-12-20"
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  impactMock.mockResolvedValue({ ok: true, data: { impact: IMPACT } });
  createLeaveMock.mockResolvedValue({ ok: true, data: { id: "leave-1" } });
});

describe("RecordLeaveSheet", () => {
  it("blocks submission without a tutor and when the end is not after the start", async () => {
    renderSheet();

    fireEvent.click(screen.getByRole("button", { name: "Record approved leave" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a tutor.");
    expect(createLeaveMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Tutor"), {
      target: { value: "tutor-1" },
    });
    fireEvent.change(document.getElementById("record-leave-end-date")!, {
      target: { value: "2026-12-20" },
    });
    fireEvent.change(document.getElementById("record-leave-end-time")!, {
      target: { value: "08:00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record approved leave" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Leave must end after it starts.",
    );
    expect(createLeaveMock).not.toHaveBeenCalled();
  });

  it("previews the affected sessions for the selected range and submits trimmed values", async () => {
    renderSheet();

    fireEvent.change(screen.getByLabelText("Tutor"), {
      target: { value: "tutor-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Next 7 days" }));

    expect(
      await screen.findByText(
        "1 scheduled session will be flagged for cover immediately.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Mia Chen")).toBeInTheDocument();
    expect(impactMock).toHaveBeenCalledWith({
      tutorId: "tutor-1",
      startsAt: "2026-12-19T22:00:00.000Z",
      endsAt: "2026-12-27T06:00:00.000Z",
    });

    // Narrowing the tutor search keeps the current selection visible.
    fireEvent.change(screen.getByLabelText("Find a tutor"), {
      target: { value: "nobody" },
    });
    expect(screen.getByRole("option", { name: "Priya Nair" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Type"), {
      target: { value: "planned" },
    });
    fireEvent.change(screen.getByLabelText("Private note (optional)"), {
      target: { value: "  Family event  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record approved leave" }));

    await waitFor(() => expect(createLeaveMock).toHaveBeenCalledTimes(1));
    expect(createLeaveMock).toHaveBeenCalledWith({
      tutorId: "tutor-1",
      startsAt: "2026-12-19T22:00:00.000Z",
      endsAt: "2026-12-27T06:00:00.000Z",
      kind: "planned",
      note: "Family event",
    });
    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith("/admin/leave?tab=upcoming&page=2", {
        scroll: false,
      }),
    );
    expect(refreshMock).toHaveBeenCalled();
  });

  it("shows a preview failure and recovers when the inputs change", async () => {
    impactMock.mockResolvedValueOnce({
      ok: false,
      message: "Could not check affected sessions.",
    });
    renderSheet();

    fireEvent.change(screen.getByLabelText("Tutor"), {
      target: { value: "tutor-1" },
    });
    expect(
      await screen.findByText("Could not check affected sessions."),
    ).toBeInTheDocument();

    impactMock.mockResolvedValueOnce({ ok: true, data: { impact: IMPACT } });
    fireEvent.change(screen.getByLabelText("Tutor"), {
      target: { value: "tutor-2" },
    });
    expect(
      await screen.findByText(
        "1 scheduled session will be flagged for cover immediately.",
      ),
    ).toBeInTheDocument();
    expect(impactMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ tutorId: "tutor-2" }),
    );
  });

  it("keeps server validation errors in the sheet and allows retrying", async () => {
    createLeaveMock.mockResolvedValueOnce({
      ok: false,
      message: "Leave must end in the future.",
    });
    renderSheet();

    fireEvent.change(screen.getByLabelText("Tutor"), {
      target: { value: "tutor-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record approved leave" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Leave must end in the future.",
    );
    expect(replaceMock).not.toHaveBeenCalled();

    createLeaveMock.mockResolvedValueOnce({ ok: true, data: { id: "leave-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Record approved leave" }));
    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith(
        "/admin/leave?tab=upcoming&page=2",
        { scroll: false },
      ),
    );
  });
});
