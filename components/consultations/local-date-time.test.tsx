// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  LocalDateBadge,
  LocalDateTime,
} from "@/components/consultations/local-date-time";

describe("LocalDateTime", () => {
  it("renders a time deterministically in the booking timezone without a UTC fallback swap", () => {
    render(
      <LocalDateTime
        iso="2030-06-14T23:30:00.000Z"
        timeZone="Australia/Melbourne"
      />,
    );

    const time = screen.getByText(/Sat, 15 June 2030/);
    expect(time).toHaveTextContent("9:30");
    expect(time).toHaveTextContent("AEST");
    expect(time).not.toHaveTextContent(/\bUTC\b/);
    expect(time).toHaveAttribute("datetime", "2030-06-14T23:30:00.000Z");
  });

  it("shows the same instant in another booking timezone with its own date and zone", () => {
    render(
      <LocalDateTime
        iso="2030-06-14T23:30:00.000Z"
        timeZone="America/New_York"
      />,
    );
    const time = screen.getByText(/Fri, 14 June 2030/);
    expect(time).toHaveTextContent("7:30");
    expect(time).toHaveTextContent(/GMT-4|EDT/);
  });

  it("renders the calendar badge day and month in the booking timezone", () => {
    render(
      <LocalDateBadge
        iso="2030-06-14T23:30:00.000Z"
        timeZone="Australia/Melbourne"
      />,
    );
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.getByText(/Jun/i)).toBeInTheDocument();
  });
});
