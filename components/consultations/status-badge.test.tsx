// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StatusBadge } from "@/components/consultations/status-badge";
import type { ConsultationStatus } from "@/lib/consultations/types";

const CASES: Array<{
  status: ConsultationStatus;
  label: string;
  dotClass: string;
}> = [
  { status: "scheduled", label: "Scheduled", dotClass: "bg-brand-blue" },
  { status: "completed", label: "Completed", dotClass: "bg-brand-navy" },
  { status: "cancelled", label: "Cancelled", dotClass: "bg-status-cancelled" },
  { status: "no_show", label: "No show", dotClass: "bg-brand-muted" },
];

describe("StatusBadge", () => {
  it.each(CASES)(
    "renders the full pill for $status with an icon and text label",
    ({ status, label }) => {
      const { container } = render(<StatusBadge status={status} />);
      const badge = container.querySelector(`[data-status="${status}"]`);
      expect(badge).not.toBeNull();
      expect(badge).toHaveTextContent(label);
      expect(badge).not.toHaveAttribute("data-variant");
      expect(badge?.querySelector("svg")).not.toBeNull();
      expect(badge?.className).toContain("rounded-full");
    },
  );

  it.each(CASES)(
    "renders a dot-and-label compact badge for $status without the pill",
    ({ status, label, dotClass }) => {
      const { container } = render(
        <StatusBadge status={status} variant="compact" />,
      );
      const badge = container.querySelector(`[data-status="${status}"]`);
      expect(badge).not.toBeNull();
      expect(badge).toHaveAttribute("data-variant", "compact");
      expect(badge).toHaveTextContent(label);
      expect(badge?.querySelector("svg")).toBeNull();
      expect(badge?.querySelector(`span[aria-hidden="true"].${dotClass}`)).not.toBeNull();
      expect(badge?.className).not.toContain("rounded-full");
      expect(badge?.className).not.toContain("ring-1");
    },
  );

  it("passes custom classes through to both variants", () => {
    const { container, rerender } = render(
      <StatusBadge status="completed" className="custom-class" />,
    );
    expect(container.querySelector("[data-status]")).toHaveClass("custom-class");

    rerender(
      <StatusBadge status="completed" variant="compact" className="custom-compact" />,
    );
    expect(container.querySelector("[data-status]")).toHaveClass("custom-compact");
  });
});
