// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FeedbackForm } from "@/components/feedback/feedback-form";

const refreshMock = vi.fn();
const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, push: pushMock }),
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

const fetchMock = vi.fn();
const CONSULTATION_ID = "f0000001-0000-4000-8000-000000000001";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  refreshMock.mockReset();
  pushMock.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function chooseOutcome(name: RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole("radio", { name }));
  });
}

describe("FeedbackForm", () => {
  it("requires an answer before sending anything", async () => {
    render(
      <FeedbackForm consultationId={CONSULTATION_ID} studentEmail="mia@example.com" />,
    );

    expect(
      screen.getByRole("group", { name: "Did this consultation solve your problem?" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Your tutor sees grouped trends only/i)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /like an admin/i })).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Choose Yes, Partly or Not yet.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows only reasons for the chosen outcome and clears them when the answer changes", async () => {
    render(
      <FeedbackForm consultationId={CONSULTATION_ID} studentEmail="mia@example.com" />,
    );

    await chooseOutcome(/^Yes/);
    expect(screen.getByRole("group", { name: /What helped\?/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Clear explanation" }));

    await chooseOutcome(/^Partly/);
    expect(screen.queryByRole("checkbox", { name: "Clear explanation" })).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Next steps are unclear" })).not.toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: /like an admin to help me/i }),
    ).toBeInTheDocument();
  });

  it("submits Not yet with reasons, comment and opt-in follow-up, then confirms", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: {
          id: "feedback-1",
          consultation_id: CONSULTATION_ID,
          outcome: "not_solved",
          reason_codes: ["ran_out_of_time"],
          comment: "We did not finish the last topic.",
          follow_up_requested: true,
          follow_up_status: "open",
          created_at: "2026-12-19T00:00:00.000Z",
          updated_at: "2026-12-19T00:00:00.000Z",
          can_edit_until: "2026-12-26T00:00:00.000Z",
          edited: false,
        },
      }),
    );

    render(
      <FeedbackForm consultationId={CONSULTATION_ID} studentEmail="mia@example.com" />,
    );

    await chooseOutcome(/^Not yet/);
    fireEvent.click(screen.getByRole("checkbox", { name: "Ran out of time" }));
    fireEvent.click(
      screen.getByRole("checkbox", { name: /like an admin to help me/i }),
    );
    fireEvent.change(screen.getByLabelText("Anything else you want to add?"), {
      target: { value: "  We did not finish the last topic.  " },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    });

    await waitFor(() => {
      expect(screen.getByText("Thanks — your feedback is saved.")).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/api/consultations/${CONSULTATION_ID}/feedback`);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({
      outcome: "not_solved",
      reasonCodes: ["ran_out_of_time"],
      comment: "We did not finish the last topic.",
      followUpRequested: true,
    });
    expect(screen.getByText(/An admin will reply to mia@example.com/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Book another consultation" })).toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalled();
  });

  it("never sends a follow-up request when the answer is Yes", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: {
          id: "feedback-2",
          consultation_id: CONSULTATION_ID,
          outcome: "solved",
          reason_codes: ["clear_explanation"],
          comment: null,
          follow_up_requested: false,
          follow_up_status: null,
          created_at: "2026-12-19T00:00:00.000Z",
          updated_at: "2026-12-19T00:00:00.000Z",
          can_edit_until: "2026-12-26T00:00:00.000Z",
          edited: false,
        },
      }),
    );

    render(
      <FeedbackForm consultationId={CONSULTATION_ID} studentEmail="mia@example.com" />,
    );

    await chooseOutcome(/^Partly/);
    fireEvent.click(
      screen.getByRole("checkbox", { name: /like an admin to help me/i }),
    );
    await chooseOutcome(/^Yes/);
    expect(
      screen.queryByRole("checkbox", { name: /like an admin to help me/i }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Clear explanation" }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    });

    await waitFor(() => {
      expect(screen.getByText("Thanks — your feedback is saved.")).toBeInTheDocument();
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      outcome: "solved",
      reasonCodes: ["clear_explanation"],
      followUpRequested: false,
    });
  });

  it("locks the follow-up choice while an admin is already handling it", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: {
          id: "feedback-3",
          consultation_id: CONSULTATION_ID,
          outcome: "not_solved",
          reason_codes: ["ran_out_of_time"],
          comment: "Still waiting.",
          follow_up_requested: true,
          follow_up_status: "contacted",
          created_at: "2026-12-19T00:00:00.000Z",
          updated_at: "2026-12-19T00:00:00.000Z",
          can_edit_until: "2026-12-26T00:00:00.000Z",
          edited: true,
        },
      }),
    );

    render(
      <FeedbackForm
        consultationId={CONSULTATION_ID}
        studentEmail="mia@example.com"
        initial={{
          outcome: "not_solved",
          reasonCodes: ["ran_out_of_time"],
          comment: "Still waiting.",
          followUpRequested: true,
          followUpStatus: "contacted",
        }}
      />,
    );

    expect(
      screen.getByText("An admin is already handling your follow-up."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: /like an admin to help me/i }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    });

    await waitFor(() => {
      expect(screen.getByText("Your changes are saved.")).toBeInTheDocument();
    });
    expect(
      screen.getByText("An admin is already handling your follow-up request."),
    ).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string).followUpRequested).toBe(true);
  });

  it("shows server errors next to the form and keeps the answers", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: "conflict",
            message: "The feedback window for this consultation has closed.",
          },
        },
        409,
      ),
    );

    render(
      <FeedbackForm consultationId={CONSULTATION_ID} studentEmail="mia@example.com" />,
    );
    await chooseOutcome(/^Yes/);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The feedback window for this consultation has closed.",
      );
    });
    expect(screen.getByRole("radio", { name: /^Yes/ })).toBeChecked();
    expect(screen.getByRole("button", { name: "Send feedback" })).toBeEnabled();
  });
});
