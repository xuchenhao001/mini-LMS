// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CoverQueueManager } from "@/components/schedule/cover-queue-manager";
import type { CoverQueueItem, ReassignmentCandidate } from "@/lib/operations/types";

const { refreshMock, replaceMock, pushMock, toastSuccessMock, toastErrorMock, candidatesMock, reassignMock } =
  vi.hoisted(() => ({
    refreshMock: vi.fn(),
    replaceMock: vi.fn(),
    pushMock: vi.fn(),
    toastSuccessMock: vi.fn(),
    toastErrorMock: vi.fn(),
    candidatesMock: vi.fn(),
    reassignMock: vi.fn(),
  }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, replace: replaceMock, push: pushMock }),
}));
vi.mock("sonner", () => ({
  toast: { success: toastSuccessMock, error: toastErrorMock },
}));
vi.mock("@/lib/operations/client", () => ({
  coverCandidatesRequest: (...args: unknown[]) => candidatesMock(...args),
  reassignConsultationRequest: (...args: unknown[]) => reassignMock(...args),
}));

const ITEMS: CoverQueueItem[] = [
  {
    handoff_id: "handoff-1",
    consultation_id: "consultation-1",
    student_name: "Mia Chen",
    scheduled_at: "2026-12-20T01:00:00.000Z",
    ends_at: "2026-12-20T02:00:00.000Z",
    duration_minutes: 60,
    time_zone: "Australia/Melbourne",
    assigned_tutor_id: "tutor-1",
    assigned_tutor_name: "Priya Nair",
    reason: "tutor_leave",
    note: "Family event",
    handoff_created_at: "2026-12-19T00:00:00.000Z",
  },
  {
    handoff_id: "handoff-2",
    consultation_id: "consultation-2",
    student_name: "Leo Williams",
    scheduled_at: "2026-12-23T01:00:00.000Z",
    ends_at: "2026-12-23T02:00:00.000Z",
    duration_minutes: 60,
    time_zone: "Australia/Melbourne",
    assigned_tutor_id: "tutor-2",
    assigned_tutor_name: "Sam Taylor",
    reason: "tutor_request",
    note: null,
    handoff_created_at: "2026-12-19T00:00:00.000Z",
  },
];

const CANDIDATES: ReassignmentCandidate[] = [
  {
    tutor_id: "tutor-eligible",
    display_name: "Alex Available",
    eligible: true,
    unavailable_reason: null,
  },
  {
    tutor_id: "tutor-busy",
    display_name: "Blair Busy",
    eligible: false,
    unavailable_reason: "Already booked",
  },
];

function renderQueue(items: CoverQueueItem[] = ITEMS, afterLastHref = "/admin/cover") {
  return render(
    <CoverQueueManager
      items={items}
      today="2026-12-20"
      timeZone="Australia/Melbourne"
      afterLastHref={afterLastHref}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  candidatesMock.mockResolvedValue({ ok: true, data: { candidates: CANDIDATES } });
  reassignMock.mockResolvedValue({ ok: true, data: { ok: true } });
});

describe("CoverQueueManager", () => {
  it("shows the empty state when there are no open requests", () => {
    renderQueue([]);
    expect(screen.getByText("No open cover requests")).toBeInTheDocument();
    expect(candidatesMock).not.toHaveBeenCalled();
  });

  it("groups requests by urgency without loading candidates until one is opened", async () => {
    renderQueue();
    expect(screen.getByRole("heading", { name: "Today", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Next 7 days", level: 2 })).toBeInTheDocument();
    expect(candidatesMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: "Assign cover" })[0]);
    expect(candidatesMock).toHaveBeenCalledTimes(1);
    expect(candidatesMock).toHaveBeenCalledWith("consultation-1");

    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByLabelText("Eligible replacement tutor")).toBeInTheDocument();
    const select = within(dialog).getByLabelText("Eligible replacement tutor");
    const confirm = within(dialog).getByRole("button", { name: "Assign cover" });
    expect(confirm).toBeDisabled();
    expect(within(dialog).getByText("1 unavailable tutor")).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "tutor-eligible" } });
    fireEvent.change(within(dialog).getByLabelText("Audit reason (optional)"), {
      target: { value: "  Cover needed  " },
    });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(reassignMock).toHaveBeenCalledWith("consultation-1", {
        tutorId: "tutor-eligible",
        reason: "Cover needed",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refreshMock).toHaveBeenCalled();
    expect(replaceMock).not.toHaveBeenCalled();
    expect(toastSuccessMock).toHaveBeenCalledWith(
      "Cover assigned. Everyone has been notified.",
    );
  });

  it("retries a candidate load failure and disables assignment when nobody is eligible", async () => {
    candidatesMock.mockResolvedValueOnce({
      ok: false,
      message: "Could not load tutor candidates.",
    });
    renderQueue([ITEMS[0]]);

    fireEvent.click(screen.getByRole("button", { name: "Assign cover" }));
    expect(
      await screen.findByText("Could not load tutor candidates."),
    ).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Assign cover" })).toBeDisabled();

    candidatesMock.mockResolvedValueOnce({
      ok: true,
      data: { candidates: [CANDIDATES[1]] },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(within(dialog).getByLabelText("Eligible replacement tutor")).toBeDisabled(),
    );
    expect(
      within(dialog).getByText(/No active tutor is free for this slot/),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Assign cover" })).toBeDisabled();
    expect(reassignMock).not.toHaveBeenCalled();
  });

  it("reloads candidates and keeps the dialog open when assignment conflicts", async () => {
    reassignMock.mockResolvedValueOnce({
      ok: false,
      code: "conflict",
      message: "That tutor is already booked at that time.",
    });
    renderQueue([ITEMS[0]], "/admin/cover?page=1");

    fireEvent.click(screen.getByRole("button", { name: "Assign cover" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(
      await within(dialog).findByLabelText("Eligible replacement tutor"),
      { target: { value: "tutor-eligible" } },
    );
    const confirm = within(dialog).getByRole("button", { name: "Assign cover" });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(toastErrorMock).toHaveBeenCalledWith(
        "That tutor is already booked at that time.",
      ),
    );
    await waitFor(() => expect(candidatesMock).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("ignores a late candidate response after switching to another request", async () => {
    let resolveFirst!: (value: unknown) => void;
    candidatesMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve;
      }),
    );
    candidatesMock.mockResolvedValueOnce({
      ok: true,
      data: {
        candidates: [
          {
            tutor_id: "tutor-second",
            display_name: "Second Eligible",
            eligible: true,
            unavailable_reason: null,
          },
        ],
      },
    });
    renderQueue();

    fireEvent.click(screen.getAllByRole("button", { name: "Assign cover" })[0]);
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getAllByRole("button", { name: "Assign cover" })[1]);
    expect(
      await screen.findByRole("option", { name: "Second Eligible" }),
    ).toBeInTheDocument();

    await act(async () => {
      resolveFirst({ ok: true, data: { candidates: CANDIDATES } });
    });
    expect(screen.getByRole("option", { name: "Second Eligible" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Alex Available" })).not.toBeInTheDocument();
  });

  it("returns to the previous page after assigning the last item on a later page", async () => {
    renderQueue([ITEMS[0]], "/admin/cover?page=1");
    fireEvent.click(screen.getByRole("button", { name: "Assign cover" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(
      await within(dialog).findByLabelText("Eligible replacement tutor"),
      { target: { value: "tutor-eligible" } },
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Assign cover" }));
    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith("/admin/cover?page=1", {
        scroll: false,
      }),
    );
    expect(refreshMock).toHaveBeenCalled();
  });
});
