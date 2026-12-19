// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminLeavePendingList } from "@/components/schedule/admin-leave-pending-list";
import type { LeaveImpact, LeaveRequestRow } from "@/lib/operations/types";

const { refreshMock, pushMock, toastSuccessMock, toastErrorMock, impactMock, reviewMock } =
  vi.hoisted(() => ({
    refreshMock: vi.fn(),
    pushMock: vi.fn(),
    toastSuccessMock: vi.fn(),
    toastErrorMock: vi.fn(),
    impactMock: vi.fn(),
    reviewMock: vi.fn(),
  }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: pushMock }),
}));
vi.mock("sonner", () => ({
  toast: { success: toastSuccessMock, error: toastErrorMock },
}));
vi.mock("@/lib/operations/client", () => ({
  leaveImpactRequest: (...args: unknown[]) => impactMock(...args),
  reviewLeaveRequest: (...args: unknown[]) => reviewMock(...args),
}));

const LEAVE: LeaveRequestRow = {
  id: "leave-1",
  tutor_id: "tutor-1",
  tutor_name: "Priya Nair",
  tutor_email: "priya.nair@contour.example",
  starts_at: "2026-12-22T00:00:00.000Z",
  ends_at: "2026-12-22T06:00:00.000Z",
  kind: "planned",
  note: "Family event",
  status: "requested",
  decision_note: null,
  created_at: "2026-12-20T00:00:00.000Z",
  reviewed_at: null,
  reviewed_by_email: null,
  affected_count: 2,
};

const IMPACT: LeaveImpact = {
  session_count: 2,
  affected_count: 2,
  sessions: [
    {
      id: "session-1",
      student_name: "Mia Chen",
      scheduled_at: "2026-12-22T01:00:00.000Z",
      ends_at: "2026-12-22T02:00:00.000Z",
      duration_minutes: 60,
      time_zone: "Australia/Melbourne",
      has_open_cover: false,
    },
    {
      id: "session-2",
      student_name: "Leo Williams",
      scheduled_at: "2026-12-22T03:00:00.000Z",
      ends_at: "2026-12-22T04:00:00.000Z",
      duration_minutes: 60,
      time_zone: "Australia/Melbourne",
      has_open_cover: false,
    },
  ],
};

function renderList(items: LeaveRequestRow[] = [LEAVE]) {
  return render(<AdminLeavePendingList items={items} timeZone="Australia/Melbourne" />);
}

beforeEach(() => {
  vi.clearAllMocks();
  impactMock.mockResolvedValue({ ok: true, data: { impact: IMPACT } });
  reviewMock.mockResolvedValue({
    ok: true,
    data: {
      review: { status: "approved", decision_note: null, affected_sessions: 2 },
    },
  });
});

describe("AdminLeavePendingList", () => {
  it("renders request details, kind label and affected-session badges", () => {
    renderList([
      LEAVE,
      {
        ...LEAVE,
        id: "leave-2",
        tutor_name: "Sam Taylor",
        kind: "sick",
        note: null,
        affected_count: 0,
      },
    ]);

    expect(screen.getByText("Priya Nair")).toBeInTheDocument();
    expect(screen.getByText("Planned leave")).toBeInTheDocument();
    expect(screen.getByText("Family event")).toBeInTheDocument();
    expect(
      screen.getByText("Affects 2 scheduled sessions · will open cover"),
    ).toBeInTheDocument();
    expect(screen.getByText("Sam Taylor")).toBeInTheDocument();
    expect(screen.getByText("Sick leave")).toBeInTheDocument();
    expect(screen.getByText("No future sessions affected")).toBeInTheDocument();
  });

  it("keeps approval disabled until the impact preview resolves, then approves", async () => {
    let resolveImpact!: (value: unknown) => void;
    impactMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveImpact = resolve;
      }),
    );
    renderList();

    fireEvent.click(screen.getByRole("button", { name: "Review & approve" }));
    const dialog = screen.getByRole("alertdialog");
    expect(screen.getByText("Checking affected sessions…")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Approve leave" }),
    ).toBeDisabled();
    expect(reviewMock).not.toHaveBeenCalled();

    await act(async () => {
      resolveImpact({ ok: true, data: { impact: IMPACT } });
    });

    expect(screen.getByText("Mia Chen")).toBeInTheDocument();
    expect(screen.getByText("Leo Williams")).toBeInTheDocument();
    const approve = within(dialog).getByRole("button", {
      name: "Approve & open 2 cover requests",
    });
    await waitFor(() => expect(approve).toBeEnabled());
    fireEvent.click(approve);

    await waitFor(() =>
      expect(reviewMock).toHaveBeenCalledWith("leave-1", "approved"),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(refreshMock).toHaveBeenCalled();
    expect(toastSuccessMock).toHaveBeenCalledWith(
      "Leave approved. 2 scheduled sessions opened for cover.",
      expect.objectContaining({ action: expect.objectContaining({ label: "Cover queue" }) }),
    );
  });

  it("shows a preview error with Retry and re-enables approval after retrying", async () => {
    impactMock.mockResolvedValueOnce({
      ok: false,
      message: "Could not check affected sessions.",
    });
    renderList();

    fireEvent.click(screen.getByRole("button", { name: "Review & approve" }));
    expect(
      await screen.findByText("Could not check affected sessions."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve leave" })).toBeDisabled();

    impactMock.mockResolvedValueOnce({
      ok: true,
      data: { impact: { session_count: 0, affected_count: 0, sessions: [] } },
    });
    fireEvent.click(screen.getByRole("button", { name: "Retry check" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Approve leave" })).toBeEnabled(),
    );
    expect(screen.getByText(/No future scheduled sessions fall inside this range/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("requires a decline reason, keeps server validation errors open and submits trimmed notes", async () => {
    reviewMock.mockResolvedValueOnce({
      ok: false,
      code: "validation_error",
      message: "Add a reason for declining leave.",
    });
    renderList();

    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Decline leave" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Add a reason for declining leave.",
    );
    expect(reviewMock).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText("Reason for declining"), {
      target: { value: "  Clash with exams  " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Decline leave" }));
    await waitFor(() =>
      expect(reviewMock).toHaveBeenCalledWith(
        "leave-1",
        "declined",
        "Clash with exams",
      ),
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Add a reason for declining leave.",
    );
    expect(dialog).toBeInTheDocument();

    reviewMock.mockResolvedValueOnce({
      ok: true,
      data: {
        review: {
          status: "declined",
          decision_note: "Clash with exams",
          affected_sessions: 0,
        },
      },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Decline leave" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toastSuccessMock).toHaveBeenCalledWith(
      "Leave declined. The tutor can see the reason.",
    );
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("closes a stale decline dialog with a toast when another reviewer already decided", async () => {
    reviewMock.mockResolvedValueOnce({
      ok: false,
      code: "conflict",
      message: "This leave request has already been reviewed.",
    });
    renderList();

    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Reason for declining"), {
      target: { value: "Too late" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Decline leave" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toastErrorMock).toHaveBeenCalledWith(
      "This leave request has already been reviewed.",
    );
    expect(refreshMock).toHaveBeenCalled();
  });
});
