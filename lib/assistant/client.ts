import type {
  ApiErrorCode,
  ApiErrorPayload,
} from "@/lib/consultations/types";
import { isAbortError } from "./abort";
import type {
  AssistantMode,
  AssistantStreamEvent,
  BriefFeedback,
  ChecklistItem,
  Citation,
  FeedbackRating,
} from "./types";

const UNEXPECTED_RESPONSE_MESSAGE =
  "The server returned an unexpected response.";
const GENERIC_ERROR_MESSAGE =
  "Something went wrong. Check your connection and try again.";
const NETWORK_ERROR_MESSAGE =
  "Could not reach the server. Check your connection and try again.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface BriefStreamHandlers {
  onContext?: (citations: Citation[], checklist: ChecklistItem[]) => void;
  onDelta?: (text: string) => void;
}

export type BriefStreamOutcome =
  | { ok: true; result: BriefFeedback }
  | {
      ok: false;
      message: string;
      code?: ApiErrorCode;
      fieldError?: string;
      aborted?: boolean;
    };

async function readErrorEnvelope(response: Response): Promise<{
  message: string;
  code?: ApiErrorCode;
  fieldError?: string;
}> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  const failure = isRecord(payload)
    ? (payload as unknown as ApiErrorPayload)
    : null;
  const error = isRecord(failure?.error) ? failure.error : null;
  const fieldErrors = isRecord(error?.fieldErrors)
    ? (error.fieldErrors as Record<string, string[]>)
    : undefined;

  return {
    message:
      typeof error?.message === "string"
        ? error.message
        : GENERIC_ERROR_MESSAGE,
    ...(typeof error?.code === "string"
      ? { code: error.code as ApiErrorCode }
      : {}),
    ...(fieldErrors?.brief?.[0] ? { fieldError: fieldErrors.brief[0] } : {}),
  };
}

function isStreamEvent(value: unknown): value is AssistantStreamEvent {
  return isRecord(value) && typeof value.type === "string";
}

/**
 * Streams `POST /api/assistant/brief` (NDJSON) and forwards context/delta
 * events to the handlers. Resolves with the final validated result, or a
 * friendly failure message. Aborts quietly when the signal is cancelled.
 */
export async function streamBriefFeedback(
  brief: string,
  handlers: BriefStreamHandlers,
  signal?: AbortSignal,
): Promise<BriefStreamOutcome> {
  let response: Response;
  try {
    response = await fetch("/api/assistant/brief", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brief }),
      signal,
    });
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      return { ok: false, aborted: true, message: "Cancelled." };
    }
    return { ok: false, message: NETWORK_ERROR_MESSAGE };
  }

  if (!response.ok) {
    const error = await readErrorEnvelope(response);
    return {
      ok: false,
      message: error.fieldError ?? error.message,
      ...(error.code ? { code: error.code } : {}),
      ...(error.fieldError ? { fieldError: error.fieldError } : {}),
    };
  }

  if (!response.body) {
    return { ok: false, message: UNEXPECTED_RESPONSE_MESSAGE };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const state: { result: BriefFeedback | null } = { result: null };
  let buffer = "";

  const handleLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line) return;

    let event: unknown;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    if (!isStreamEvent(event)) return;

    if (event.type === "context") {
      const citations = Array.isArray(event.citations)
        ? (event.citations as Citation[])
        : [];
      const checklist = Array.isArray(event.checklist)
        ? (event.checklist as ChecklistItem[])
        : [];
      handlers.onContext?.(citations, checklist);
      return;
    }

    if (event.type === "delta" && typeof event.text === "string") {
      if (event.text) handlers.onDelta?.(event.text);
      return;
    }

    if (event.type === "result" && isRecord(event.result)) {
      state.result = event.result as unknown as BriefFeedback;
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      let newlineIndex = buffer.indexOf("\n");
      while (newlineIndex >= 0) {
        handleLine(buffer.slice(0, newlineIndex));
        buffer = buffer.slice(newlineIndex + 1);
        newlineIndex = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleLine(buffer);
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      return { ok: false, aborted: true, message: "Cancelled." };
    }
    return {
      ok: false,
      message: "The connection dropped while checking your brief. Try again.",
    };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The reader was already released.
    }
  }

  if (state.result) {
    return { ok: true, result: state.result };
  }

  return {
    ok: false,
    message: "The assistant stopped before finishing. Try again.",
  };
}

/** POST /api/assistant/feedback */
export async function submitAssistantFeedbackRequest(input: {
  rating: FeedbackRating;
  mode: AssistantMode;
  citationSlugs: string[];
}): Promise<{ ok: boolean; message?: string }> {
  try {
    const response = await fetch("/api/assistant/feedback", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    if (response.ok) return { ok: true };
    const error = await readErrorEnvelope(response);
    return { ok: false, message: error.message };
  } catch {
    return { ok: false, message: NETWORK_ERROR_MESSAGE };
  }
}
