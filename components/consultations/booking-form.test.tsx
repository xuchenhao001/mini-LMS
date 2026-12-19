// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BookingForm } from "@/components/consultations/booking-form";
import type { BookingTutor } from "@/lib/operations/types";
import { DEFAULT_SCHEDULING_POLICY } from "@/lib/scheduling/policy";

const TUTOR_ID = "55555555-5555-4555-8555-555555555555";
const TUTORS: BookingTutor[] = [
  {
    id: TUTOR_ID,
    display_name: "Priya Nair",
    rules: [1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      start_local: "08:00",
      end_local: "20:00",
    })),
    time_off: [],
    busy: [],
  },
];

function selectTutor() {
  fireEvent.change(screen.getByLabelText("Tutor"), {
    target: { value: TUTOR_ID },
  });
}

const pushMock = vi.fn();
const refreshMock = vi.fn();
const toastSuccessMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));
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
vi.mock("sonner", () => ({
  toast: { success: (...args: unknown[]) => toastSuccessMock(...args), error: vi.fn() },
}));

const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2030-06-01T00:00:00.000Z"));
  fetchMock.mockReset();
  pushMock.mockReset();
  refreshMock.mockReset();
  toastSuccessMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function chooseValidSlot() {
  fireEvent.click(
    screen.getByRole("button", { name: /date and time.*choose a date and time/i }),
  );
  const buttons = Array.from(
    document.querySelectorAll<HTMLButtonElement>("button[data-day]"),
  );
  const fifteenth = buttons.find(
    (button) => button.textContent?.trim() === "15" && !button.hasAttribute("data-outside"),
  );
  if (!fifteenth) throw new Error("Day 15 not found");
  fireEvent.click(fifteenth);
  const group = screen.getByRole("group", { name: "Available times" });
  fireEvent.click(within(group).getByRole("button", { name: /9:00\s?am/i }));
}

describe("BookingForm", () => {
  it("validates required fields on submit, links errors and focuses the first invalid field", () => {
    render(
      <BookingForm
        defaultFirstName="Mia"
        defaultLastName="Chen"
        policy={DEFAULT_SCHEDULING_POLICY}
        tutors={TUTORS}
      />,
    );

    selectTutor();
    fireEvent.click(screen.getByRole("button", { name: /book consultation/i }));

    expect(screen.getByText("Enter a reason for the consultation.")).toBeInTheDocument();
    expect(screen.getByText("Choose a date and time.")).toBeInTheDocument();
    const reason = screen.getByLabelText("Reason for consultation");
    expect(reason).toHaveAttribute("aria-invalid", "true");
    expect(reason).toHaveAttribute("aria-describedby", "booking-reason-error");
    expect(reason).toHaveFocus();

    const picker = screen.getByRole("button", { name: /date and time.*choose/i });
    expect(picker).toHaveAttribute("aria-invalid", "true");
    expect(picker).toHaveAttribute("aria-describedby", "booking-scheduled-at-error");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("submits localStart and timeZone with an Idempotency-Key and redirects on success", async () => {
    const created = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      student_id: "11111111-1111-4111-8111-111111111111",
      first_name: "Mia",
      last_name: "Chen",
      reason: "Calculus",
      scheduled_at: "2030-06-14T23:00:00.000Z",
      time_zone: "Australia/Melbourne",
      duration_minutes: 60,
      status: "scheduled",
      created_at: "2030-06-01T00:00:00.000Z",
      updated_at: "2030-06-01T00:00:00.000Z",
    };
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ data: created }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <BookingForm
        defaultFirstName="Mia"
        defaultLastName="Chen"
        policy={DEFAULT_SCHEDULING_POLICY}
        tutors={TUTORS}
      />,
    );

    selectTutor();
    fireEvent.change(screen.getByLabelText("Reason for consultation"), {
      target: { value: "Calculus" },
    });
    await chooseValidSlot();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /book consultation/i }));
    });
    expect(pushMock).toHaveBeenCalledWith("/dashboard");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/consultations");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      firstName: "Mia",
      lastName: "Chen",
      reason: "Calculus",
      tutorId: TUTOR_ID,
      localStart: "2030-06-15T09:00",
      timeZone: "Australia/Melbourne",
    });
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
    expect(toastSuccessMock).toHaveBeenCalledWith("Consultation booked.");
    expect(refreshMock).toHaveBeenCalled();
  });

  it("maps a server schedule error onto the date field and keeps the form usable", async () => {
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
      <BookingForm
        defaultFirstName="Mia"
        defaultLastName="Chen"
        policy={DEFAULT_SCHEDULING_POLICY}
        tutors={TUTORS}
      />,
    );
    selectTutor();
    fireEvent.change(screen.getByLabelText("Reason for consultation"), {
      target: { value: "Calculus" },
    });
    await chooseValidSlot();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /book consultation/i }));
    });

    expect(
      screen.getByText("You already have a consultation at that time."),
    ).toBeInTheDocument();
    const picker = screen.getByRole("button", { name: /date and time.*9:00/i });
    expect(picker).toHaveAttribute("aria-invalid", "true");
    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /book consultation/i })).toBeEnabled();
  });

  it("shows a form-level alert on network failure and reuses the same idempotency key on retry", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
              student_id: "11111111-1111-4111-8111-111111111111",
              first_name: "Mia",
              last_name: "Chen",
              reason: "Calculus",
              scheduled_at: "2030-06-14T23:00:00.000Z",
              time_zone: "Australia/Melbourne",
              duration_minutes: 60,
              status: "scheduled",
              created_at: "2030-06-01T00:00:00.000Z",
              updated_at: "2030-06-01T00:00:00.000Z",
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <BookingForm
        defaultFirstName="Mia"
        defaultLastName="Chen"
        policy={DEFAULT_SCHEDULING_POLICY}
        tutors={TUTORS}
      />,
    );
    selectTutor();
    fireEvent.change(screen.getByLabelText("Reason for consultation"), {
      target: { value: "Calculus" },
    });
    await chooseValidSlot();
    const submit = screen.getByRole("button", { name: /book consultation/i });

    await act(async () => {
      fireEvent.click(submit);
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not reach the server. Check your connection and try again.",
    );
    expect(submit).toBeEnabled();

    await act(async () => {
      fireEvent.click(submit);
    });
    expect(pushMock).toHaveBeenCalledWith("/dashboard");
    const firstKey = (
      (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>
    )["Idempotency-Key"];
    const secondKey = (
      (fetchMock.mock.calls[1][1] as RequestInit).headers as Record<string, string>
    )["Idempotency-Key"];
    expect(secondKey).toBe(firstKey);
  });
});
