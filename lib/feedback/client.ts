import { apiRequest, type ApiResult } from "@/lib/consultations/client";
import type { SavedFeedback } from "@/lib/feedback/types";
import type {
  FeedbackTriageAction,
  SaveFeedbackInput,
} from "@/lib/feedback/validation";

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export function saveFeedbackRequest(
  consultationId: string,
  input: SaveFeedbackInput,
): Promise<ApiResult<SavedFeedback>> {
  return apiRequest(
    `/api/consultations/${encodeURIComponent(consultationId)}/feedback`,
    jsonInit("PUT", input),
  );
}

export function dismissFeedbackRequest(
  consultationId: string,
): Promise<ApiResult<{ dismissed: boolean }>> {
  return apiRequest(
    `/api/consultations/${encodeURIComponent(consultationId)}/feedback/dismiss`,
    { method: "POST" },
  );
}

export function feedbackCaseActionRequest<T = unknown>(
  feedbackId: string,
  input: FeedbackTriageAction,
): Promise<ApiResult<T>> {
  return apiRequest(
    `/api/admin/feedback/${encodeURIComponent(feedbackId)}`,
    jsonInit("PATCH", input),
  );
}
