// @vitest-environment jsdom

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BriefAssistant } from "@/components/consultations/brief-assistant";
import {
  streamBriefFeedback,
  submitAssistantFeedbackRequest,
} from "@/lib/assistant/client";
import type {
  BriefFeedback,
  ChecklistItem,
  Citation,
} from "@/lib/assistant/types";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("@/lib/assistant/client", () => ({
  streamBriefFeedback: vi.fn(),
  submitAssistantFeedbackRequest: vi.fn(),
}));

const mockedStream = vi.mocked(streamBriefFeedback);
const mockedFeedback = vi.mocked(submitAssistantFeedbackRequest);

const BRIEF = "Maths Methods 1/2 — calculus and SAC preparation.";

const CITATION: Citation = {
  number: 1,
  slug: "vce-mathematical-methods",
  title: "VCE Mathematical Methods",
  url: "https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/mathematical-methods/vce-mathematical-methods",
  source: "VCAA",
  topic: "VCE Mathematics",
  lastReviewedAt: "2026-12-19",
};

const CHECKLIST: ChecklistItem[] = [
  { id: "subject", status: "good", label: "Names a subject or course" },
  {
    id: "context",
    status: "improve",
    label: "Mention what you've tried or where you're stuck",
    hint: "For example, a past SAC question, a draft paragraph or a topic that isn't clicking.",
  },
];

const AI_RESULT: BriefFeedback = {
  mode: "ai",
  summary: "You need help with chain rule questions before your SAC [1].",
  suggestions: ["Name the calculus topic that is hardest."],
  clarifyingQuestions: ["Which calculus question type is unclear?"],
  draftReason:
    "I need help with chain rule questions in Maths Methods 1/2 before my SAC.",
  checklist: CHECKLIST,
  citations: [CITATION],
};

const FALLBACK_RESULT: BriefFeedback = {
  mode: "fallback",
  summary: null,
  suggestions: [],
  clarifyingQuestions: [],
  draftReason: null,
  checklist: CHECKLIST,
  citations: [CITATION],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolver) => {
    resolve = resolver;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockedFeedback.mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("BriefAssistant", () => {
  it("asks for a few words before sending a too-short brief", async () => {
    const user = userEvent.setup();
    render(<BriefAssistant brief="hi" onApplyDraft={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /check my brief/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Write a few words about what you need help with first.",
    );
    expect(screen.getByRole("button", { name: /check my brief/i })).toBeEnabled();
    expect(mockedStream).not.toHaveBeenCalled();
  });

  it("shows a pending state while waiting for the stream", async () => {
    const user = userEvent.setup();
    const pending = deferred<Awaited<ReturnType<typeof streamBriefFeedback>>>();
    mockedStream.mockReturnValue(pending.promise);

    render(<BriefAssistant brief={BRIEF} onApplyDraft={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: /check my brief/i }));

    const button = screen.getByRole("button", { name: /checking/i });
    expect(button).toBeDisabled();
    expect(screen.getByText("Reading your brief…")).toBeInTheDocument();
    expect(mockedStream).toHaveBeenCalledWith(
      BRIEF,
      expect.objectContaining({
        onContext: expect.any(Function),
        onDelta: expect.any(Function),
      }),
      expect.any(AbortSignal),
    );

    pending.resolve({ ok: true, result: AI_RESULT });
    expect(
      await screen.findByText(/You need help with chain rule questions/),
    ).toBeInTheDocument();
  });

  it("renders the AI result, applies the draft and sends thumbs feedback", async () => {
    const user = userEvent.setup();
    const onApplyDraft = vi.fn();

    mockedStream.mockImplementation(async (_brief, handlers) => {
      handlers.onContext?.([CITATION], CHECKLIST);
      handlers.onDelta?.("You need help with ");
      handlers.onDelta?.("chain rule questions before your SAC [1].");
      return { ok: true, result: AI_RESULT };
    });

    render(<BriefAssistant brief={BRIEF} onApplyDraft={onApplyDraft} />);
    await user.click(screen.getByRole("button", { name: /check my brief/i }));

    expect(await screen.findByRole("heading", { name: "Brief check" })).toBeInTheDocument();
    expect(
      screen.getByText(/You need help with chain rule questions before your SAC/),
    ).toBeInTheDocument();

    const citationLink = screen.getByRole("link", {
      name: "Source 1: VCE Mathematical Methods",
    });
    expect(citationLink).toHaveAttribute("href", CITATION.url);

    expect(screen.getByText("Name the calculus topic that is hardest.")).toBeInTheDocument();
    expect(screen.getByText("Which calculus question type is unclear?")).toBeInTheDocument();

    expect(screen.getByText("Names a subject or course")).toBeInTheDocument();
    expect(
      screen.getByText("Mention what you've tried or where you're stuck"),
    ).toBeInTheDocument();

    const sourceLink = screen.getByRole("link", {
      name: "VCE Mathematical Methods",
    });
    expect(sourceLink).toHaveAttribute("href", CITATION.url);
    expect(
      screen.getByText("VCAA · VCE Mathematics · Reviewed 19 Dec 2026"),
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        "I need help with chain rule questions in Maths Methods 1/2 before my SAC.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/AI suggestions can be wrong/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Use this wording" }));
    expect(onApplyDraft).toHaveBeenCalledWith(AI_RESULT.draftReason);
    expect(screen.getByText("Added to your brief")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "This check was helpful" }),
    );

    expect(mockedFeedback).toHaveBeenCalledWith({
      rating: "up",
      mode: "ai",
      citationSlugs: ["vce-mathematical-methods"],
    });
    expect(
      await screen.findByText(/Thanks — your feedback helps improve this tool/),
    ).toBeInTheDocument();

    // After a successful check the trigger offers a fresh check.
    expect(screen.getByRole("button", { name: /check again/i })).toBeEnabled();
  });

  it("shows the fallback explanation with sources and checklist but no draft", async () => {
    const user = userEvent.setup();
    mockedStream.mockResolvedValue({ ok: true, result: FALLBACK_RESULT });

    render(<BriefAssistant brief={BRIEF} onApplyDraft={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: /check my brief/i }));

    expect(
      await screen.findByText(
        "AI suggestions aren't available right now. Use the checklist and official sources below to strengthen your brief.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /VCE Mathematical Methods/ }).length).toBeGreaterThan(0);
    expect(screen.getByText("Names a subject or course")).toBeInTheDocument();
    expect(screen.queryByText("Suggested wording")).not.toBeInTheDocument();
    expect(screen.queryByText("What we understood")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Use this wording" }),
    ).not.toBeInTheDocument();
  });

  it("shows a friendly error and lets the student retry", async () => {
    const user = userEvent.setup();
    mockedStream.mockResolvedValue({
      ok: false,
      message: "Too many requests. Wait a few minutes and try again.",
      code: "rate_limited",
    });

    render(<BriefAssistant brief={BRIEF} onApplyDraft={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: /check my brief/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many requests. Wait a few minutes and try again.",
    );
    expect(
      screen.queryByRole("heading", { name: "Brief check" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /check again/i })).toBeEnabled();
  });

  it("streams summary deltas into the panel while the check is still running", async () => {
    const user = userEvent.setup();
    const pending = deferred<Awaited<ReturnType<typeof streamBriefFeedback>>>();
    mockedStream.mockImplementation((_brief, handlers) => {
      handlers.onContext?.([CITATION], CHECKLIST);
      handlers.onDelta?.("You need help with chain");
      handlers.onDelta?.(" rule questions");
      return pending.promise;
    });

    render(<BriefAssistant brief={BRIEF} onApplyDraft={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: /check my brief/i }));

    const region = screen.getByRole("region", { name: "Brief check" });
    expect(region).toHaveAttribute("aria-busy", "true");
    expect(
      screen.getByText("You need help with chain rule questions"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /checking/i })).toBeDisabled();

    pending.resolve({
      ok: true,
      result: { ...AI_RESULT, summary: "Final restatement [1]." },
    });

    expect(await screen.findByText("Final restatement")).toBeInTheDocument();
    expect(region).toHaveAttribute("aria-busy", "false");
    expect(screen.getByRole("button", { name: /check again/i })).toBeEnabled();
  });

  it("keeps the feedback buttons available when sending feedback fails", async () => {
    const user = userEvent.setup();
    mockedStream.mockResolvedValue({ ok: true, result: AI_RESULT });
    mockedFeedback.mockResolvedValue({
      ok: false,
      message: "Could not save your feedback. Try again.",
    });

    render(<BriefAssistant brief={BRIEF} onApplyDraft={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: /check my brief/i }));
    await screen.findByRole("heading", { name: "Brief check" });

    const down = screen.getByRole("button", {
      name: "This check was not helpful",
    });
    await user.click(down);

    expect(
      await screen.findByText("Could not save your feedback. Try again."),
    ).toBeInTheDocument();
    expect(mockedFeedback).toHaveBeenCalledWith({
      rating: "down",
      mode: "ai",
      citationSlugs: ["vce-mathematical-methods"],
    });
    expect(down).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "This check was helpful" }),
    ).toBeEnabled();
  });

  it("redirects to login when the session has expired", async () => {
    const user = userEvent.setup();
    mockedStream.mockResolvedValue({
      ok: false,
      message: "Sign in to continue.",
      code: "unauthenticated",
    });

    render(<BriefAssistant brief={BRIEF} onApplyDraft={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: /check my brief/i }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/login"));
  });

  it("flags a stale check when the brief changes and re-checks the new wording", async () => {
    const user = userEvent.setup();
    mockedStream.mockResolvedValue({ ok: true, result: AI_RESULT });
    const { rerender } = render(
      <BriefAssistant brief={BRIEF} onApplyDraft={vi.fn()} />,
    );

    await user.click(screen.getByRole("button", { name: /check my brief/i }));
    await screen.findByRole("heading", { name: "Brief check" });

    rerender(
      <BriefAssistant
        brief="Maths Methods 1/2 — integration by parts practice."
        onApplyDraft={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/You've edited your brief since this check/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /check again/i }));
    await waitFor(() =>
      expect(mockedStream).toHaveBeenLastCalledWith(
        "Maths Methods 1/2 — integration by parts practice.",
        expect.any(Object),
        expect.any(AbortSignal),
      ),
    );
  });
});
