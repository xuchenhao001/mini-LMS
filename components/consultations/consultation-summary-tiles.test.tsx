// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ConsultationSummaryTiles } from "@/components/consultations/consultation-summary-tiles";
import { HERO_SUMMARY_FIXTURE } from "@/lib/consultations/summary";

describe("ConsultationSummaryTiles", () => {
  it("renders the compact preview from the shared fixture with all five statuses", () => {
    const { container } = render(
      <ConsultationSummaryTiles counts={HERO_SUMMARY_FIXTURE} variant="preview" />,
    );

    const tiles = Array.from(container.querySelectorAll("[data-summary-key]"));
    expect(tiles.map((tile) => tile.getAttribute("data-summary-key"))).toEqual([
      "scheduled",
      "completed",
      "cancelled",
      "no_show",
      "total",
    ]);
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "2Scheduled",
      "1Completed",
      "1Cancelled",
      "0No show",
      "4Total bookings",
    ]);
    expect(container.querySelector('[class*="text-[0.58rem]"]')).toBeNull();
    expect(container.querySelector("[data-preview-summary]")).not.toBeNull();
  });

  it("renders full dashboard cards with explanations and the same labels", () => {
    const { container, getByLabelText } = render(
      <ConsultationSummaryTiles
        counts={{ ...HERO_SUMMARY_FIXTURE, cancelled: 0, total: 3 }}
        label="Consultation summary"
      />,
    );

    expect(getByLabelText("Consultation summary")).toBeInTheDocument();
    expect(container.textContent).toContain("Total bookings");
    expect(container.textContent).toContain("Cancelled");
    expect(container.textContent).toContain("Includes cancelled and closed");
    expect(container.querySelectorAll("[data-summary-key]")).toHaveLength(5);
  });
});
