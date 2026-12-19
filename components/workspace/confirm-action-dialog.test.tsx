// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ConfirmActionDialog } from "@/components/workspace/confirm-action-dialog";

describe("ConfirmActionDialog", () => {
  it("shows the consequence copy and calls onConfirm once", () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <ConfirmActionDialog
        open
        onOpenChange={onOpenChange}
        title="Approve leave?"
        description="One session will open for cover."
        confirmLabel="Approve & open 1 cover request"
        onConfirm={onConfirm}
      >
        <p>Details about the affected session.</p>
      </ConfirmActionDialog>,
    );

    expect(screen.getByText("Approve leave?")).toBeInTheDocument();
    expect(screen.getByText("One session will open for cover.")).toBeInTheDocument();
    expect(screen.getByText("Details about the affected session.")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Approve & open 1 cover request" }),
    );
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("keeps the confirm action disabled while preview data is unavailable", () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmActionDialog
        open
        onOpenChange={() => {}}
        title="Approve leave?"
        description="Checking affected sessions."
        confirmLabel="Approve leave"
        confirmDisabled
        onConfirm={onConfirm}
      />,
    );

    const confirm = screen.getByRole("button", { name: "Approve leave" });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("shows the pending label and blocks both actions while saving", () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <ConfirmActionDialog
        open
        onOpenChange={onOpenChange}
        title="Approve leave?"
        description="One session will open for cover."
        confirmLabel="Approve leave"
        pendingLabel="Approving…"
        pending
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole("button", { name: "Approving…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Approving…" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes through Cancel and honours a destructive confirm style", () => {
    const onOpenChange = vi.fn();
    render(
      <ConfirmActionDialog
        open
        onOpenChange={onOpenChange}
        title="Deactivate tutor?"
        description="Future sessions will be flagged for cover."
        confirmLabel="Deactivate tutor"
        destructive
        onConfirm={() => {}}
      />,
    );

    const confirm = screen.getByRole("button", { name: "Deactivate tutor" });
    expect(confirm.className).toContain("text-destructive");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
