// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PersonDetailSheet } from "@/components/workspace/person-detail-sheet";
import type { PeopleRole, PersonRow } from "@/lib/operations/types";

const { replaceMock, refreshMock, pushMock, toastSuccessMock, toastErrorMock, actionMock } =
  vi.hoisted(() => ({
    replaceMock: vi.fn(),
    refreshMock: vi.fn(),
    pushMock: vi.fn(),
    toastSuccessMock: vi.fn(),
    toastErrorMock: vi.fn(),
    actionMock: vi.fn(),
  }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, refresh: refreshMock, push: pushMock }),
}));
vi.mock("sonner", () => ({
  toast: { success: toastSuccessMock, error: toastErrorMock },
}));
vi.mock("@/lib/operations/client", () => ({
  peopleActionRequest: (...args: unknown[]) => actionMock(...args),
}));

const ROLES: PeopleRole[] = [
  { code: "student", label: "Student", description: "Books and manages consultations." },
  { code: "tutor", label: "Tutor", description: "Delivers assigned consultations." },
  { code: "coordinator", label: "Coordinator", description: "Runs day-to-day operations." },
  { code: "admin", label: "Admin", description: "Manages people, settings and audit." },
];

const TUTOR: PersonRow = {
  id: "person-1",
  email: "priya.nair@contour.example",
  display_name: "Priya Nair",
  roles: ["tutor"],
  tutor_active: true,
  is_last_admin: false,
  future_sessions_count: 3,
};

const LAST_ADMIN: PersonRow = {
  id: "person-admin",
  email: "admin@contour.example",
  display_name: "Alex Morgan",
  roles: ["admin", "student"],
  tutor_active: null,
  is_last_admin: true,
  future_sessions_count: 0,
};

function renderSheet(person: PersonRow | null = TUTOR) {
  return render(
    <PersonDetailSheet
      person={person}
      roles={ROLES}
      closeHref="/admin/people?scope=staff&page=2"
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  actionMock.mockResolvedValue({ ok: true, data: { person: null } });
});

describe("PersonDetailSheet", () => {
  it("renders nothing without a selected person and closes through the URL", () => {
    const { container, rerender } = renderSheet(null);
    expect(container).toBeEmptyDOMElement();

    rerender(
      <PersonDetailSheet
        person={TUTOR}
        roles={ROLES}
        closeHref="/admin/people?scope=staff&page=2"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(replaceMock).toHaveBeenCalledWith(
      "/admin/people?scope=staff&page=2",
      { scroll: false },
    );
  });

  it("explains why the last admin cannot be removed", () => {
    renderSheet(LAST_ADMIN);
    const rows = screen.getAllByRole("listitem");
    const adminRow = rows.find(
      (row) => row.querySelector("p")?.textContent?.trim() === "Admin",
    );
    const studentRow = rows.find(
      (row) => row.querySelector("p")?.textContent?.trim() === "Student",
    );

    expect(adminRow).toBeDefined();
    expect(
      within(adminRow!).getByText(
        "The last admin cannot be removed. Grant Admin to someone else first.",
      ),
    ).toBeInTheDocument();
    expect(within(adminRow!).getByRole("button", { name: "Remove" })).toBeDisabled();
    expect(within(studentRow!).getByRole("button", { name: "Remove" })).toBeEnabled();
  });

  it("confirms tutor deactivation with the future-session impact before calling the API", async () => {
    renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "Deactivate tutor" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("Deactivate Priya Nair?")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "New assignments will be blocked and 3 future scheduled sessions will be flagged for cover. Open cover requests are kept.",
      ),
    ).toBeInTheDocument();
    expect(actionMock).not.toHaveBeenCalled();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Deactivate tutor" }),
    );
    await waitFor(() =>
      expect(actionMock).toHaveBeenCalledWith({
        action: "set_tutor_active",
        active: false,
        userId: "person-1",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(refreshMock).toHaveBeenCalled();
    expect(toastSuccessMock).toHaveBeenCalledWith("Tutor deactivated.");
  });

  it("grants a role only after confirmation and resets the picker", async () => {
    renderSheet();
    const select = screen.getByLabelText("Add role");
    fireEvent.change(select, { target: { value: "coordinator" } });
    fireEvent.click(screen.getByRole("button", { name: "Grant role" }));
    const dialog = screen.getByRole("alertdialog");
    expect(
      within(dialog).getByText("Grant Coordinator to Priya Nair?"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Runs day-to-day operations."),
    ).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Grant Coordinator" }));
    await waitFor(() =>
      expect(actionMock).toHaveBeenCalledWith({
        action: "grant_role",
        role: "coordinator",
        userId: "person-1",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(select).toHaveValue("");
    expect(refreshMock).toHaveBeenCalled();
  });

  it("validates and saves a trimmed display name", async () => {
    renderSheet();
    const save = screen.getByRole("button", { name: "Save name" });
    const input = screen.getByDisplayValue("Priya Nair");
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "   " } });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: "  Priya N.  " } });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() =>
      expect(actionMock).toHaveBeenCalledWith({
        action: "set_display_name",
        displayName: "Priya N.",
        userId: "person-1",
      }),
    );
    expect(toastSuccessMock).toHaveBeenCalledWith("Display name updated.");
  });

  it("keeps the confirmation open and reports an error when the API rejects", async () => {
    actionMock.mockResolvedValueOnce({
      ok: false,
      code: "validation_error",
      message: "That person no longer exists.",
    });
    renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "Deactivate tutor" }));
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Deactivate tutor" }),
    );
    await waitFor(() =>
      expect(toastErrorMock).toHaveBeenCalledWith("That person no longer exists."),
    );
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
