// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PendingFeedbackPrompt } from "@/components/feedback/pending-feedback-prompt";
import type { PendingFeedbackItem } from "@/lib/feedback/types";

const refreshMock = vi.fn();
const toastErrorMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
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
  toast: { error: (...args: unknown[]) => toastErrorMock(...args) },
}));

const fetchMock = vi.fn();

function pendingItem(
  overrides: Partial<PendingFeedbackItem> = {},
): PendingFeedbackItem {
  return {
    consultation_id: "11111111-1111-4111-8111-111111111111",
    available_at: "2030-06-15T00:00:00.000Z",
    expires_at: "2030-06-29T00:00:00.000Z",
    scheduled_at: "2030-06-14T23:30:00.000Z",
    ends_at: "2030-06-15T00:30:00.000Z",
    time_zone: "Australia/Melbourne",
    tutor_name: "Priya Nair",
    ...overrides,
  };
}

beforeEach(() => {
  refreshMock.mockReset();
  toastErrorMock.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PendingFeedbackPrompt", () => {
  it("renders nothing when there is no pending feedback", () => {
    const { container } = render(<PendingFeedbackPrompt pending={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the latest invitation, links to it and mentions additional waiting consultations", () => {
    render(
      <PendingFeedbackPrompt
        pending={[
          pendingItem(),
          pendingItem({
            consultation_id: "22222222-2222-4222-8222-222222222222",
            tutor_name: "Sam Taylor",
          }),
          pendingItem({
            consultation_id: "33333333-3333-4333-8333-333333333333",
            tutor_name: "Sam Taylor",
          }),
        ]}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "How did your consultation go?" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Consultation with Priya Nair/)).toBeInTheDocument();
    expect(
      screen.getByText(/2 more consultations are waiting for feedback/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Give feedback/ })).toHaveAttribute(
      "href",
      "/feedback/11111111-1111-4111-8111-111111111111",
    );
  });

  it("dismisses the latest invitation through the API and refreshes the dashboard", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ data: { dismissed: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<PendingFeedbackPrompt pending={[pendingItem()]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    });

    await waitFor(() => {
      expect(refreshMock).toHaveBeenCalledTimes(1);
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "/api/consultations/11111111-1111-4111-8111-111111111111/feedback/dismiss",
    );
    expect(init.method).toBe("POST");
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it("keeps the prompt and reports an error when dismissal fails", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: "conflict",
            message: "Feedback has already been recorded for this consultation.",
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(<PendingFeedbackPrompt pending={[pendingItem()]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    });

    await waitFor(() => {
      expect(toastErrorMock).toHaveBeenCalledWith(
        "Feedback has already been recorded for this consultation.",
      );
    });
    expect(refreshMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Not now" })).toBeEnabled();
  });
});
