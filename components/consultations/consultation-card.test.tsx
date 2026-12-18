// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConsultationCard } from "@/components/consultations/consultation-card";
import { DEFAULT_SCHEDULING_POLICY } from "@/lib/scheduling/policy";
import { makeConsultation } from "@/tests/helpers/fixtures";

const refreshMock = vi.fn();
const pushMock = vi.fn();
const toastErrorMock = vi.fn();
const toastSuccessMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: pushMock }),
}));
vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccessMock(...args),
    error: (...args: unknown[]) => toastErrorMock(...args),
  },
}));

const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  // Saturday 1 June 2030, 10:00 am Australia/Melbourne.
  vi.setSystemTime(new Date("2030-06-01T00:00:00.000Z"));
  refreshMock.mockReset();
  pushMock.mockReset();
  toastErrorMock.mockReset();
  toastSuccessMock.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ConsultationCard", () => {
  it("prefills the reschedule picker in the booking timezone and keeps the dialog open on a server overlap error", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "conflict",
            message: "You already have a consultation at that time.",
            fieldErrors: {
              scheduledAt: ["You already have a consultation at that time."],
            },
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <ConsultationCard
        consultation={makeConsultation({
          scheduled_at: "2030-06-14T23:30:00.000Z",
          time_zone: "Australia/Melbourne",
          duration_minutes: 60,
        })}
        policy={DEFAULT_SCHEDULING_POLICY}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^reschedule$/i }));
    const dialog = screen.getByRole("dialog", { name: "Reschedule consultation" });
    expect(dialog).toBeInTheDocument();

    const trigger = screen.getByRole("button", {
      name: /new date and time.*sat, 15 june 2030, 9:30 am aest/i,
    });
    expect(trigger).toHaveTextContent("AEST");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save new time/i }));
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/consultations/");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({
      localStart: "2030-06-15T09:30",
      timeZone: "Australia/Melbourne",
    });
    expect(
      screen.getByText("You already have a consultation at that time."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: "Reschedule consultation" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save new time/i })).toBeEnabled();
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it("hides all actions and calendar export on cancelled consultations", () => {
    render(
      <ConsultationCard
        consultation={makeConsultation({ status: "cancelled" })}
        policy={DEFAULT_SCHEDULING_POLICY}
      />,
    );

    expect(screen.getByText(/Cancelled consultations are kept for history/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reschedule/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^cancel$/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /add to calendar/i })).toBeNull();
  });
});
