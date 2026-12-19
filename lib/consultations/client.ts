import type {
  ApiErrorCode,
  ApiErrorPayload,
  ApiSuccessPayload,
  Consultation,
} from "@/lib/consultations/types";
import type {
  CreateConsultationInput,
  UpdateConsultationInput,
} from "@/lib/consultations/validation";

export type ApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      message: string;
      code?: ApiErrorCode;
      fieldErrors?: Record<string, string[]>;
    };

/** Picks the schedule-related field error from an API result, if any. */
export function scheduleFieldError(
  result: Extract<ApiResult<unknown>, { ok: false }>,
): string | undefined {
  return (
    result.fieldErrors?.scheduledAt?.[0] ??
    result.fieldErrors?.localStart?.[0] ??
    result.fieldErrors?.timeZone?.[0]
  );
}

const UNEXPECTED_RESPONSE_MESSAGE =
  "The server returned an unexpected response.";
const GENERIC_ERROR_MESSAGE =
  "Something went wrong. Check your connection and try again.";
const NETWORK_ERROR_MESSAGE =
  "Could not reach the server. Check your connection and try again.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function parseApiResponse<T>(response: Response): Promise<ApiResult<T>> {
  let payload: unknown = null;

  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (response.ok) {
    if (isRecord(payload) && "data" in payload) {
      const success = payload as unknown as ApiSuccessPayload<T>;
      return { ok: true, data: success.data };
    }
    return { ok: false, message: UNEXPECTED_RESPONSE_MESSAGE };
  }

  const failure = isRecord(payload)
    ? (payload as unknown as ApiErrorPayload)
    : null;
  const error = isRecord(failure?.error) ? failure.error : null;

  return {
    ok: false,
    message: typeof error?.message === "string" ? error.message : GENERIC_ERROR_MESSAGE,
    ...(typeof error?.code === "string" ? { code: error.code } : {}),
    ...(isRecord(error?.fieldErrors)
      ? { fieldErrors: error.fieldErrors as Record<string, string[]> }
      : {}),
  };
}

export async function apiRequest<T>(
  input: RequestInfo | URL,
  init: RequestInit,
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(input, {
      credentials: "same-origin",
      ...init,
    });
    return await parseApiResponse<T>(response);
  } catch {
    return { ok: false, message: NETWORK_ERROR_MESSAGE };
  }
}

/** POST /api/consultations */
export function createConsultationRequest(
  input: CreateConsultationInput,
  options: { idempotencyKey?: string } = {},
): Promise<ApiResult<Consultation>> {
  return apiRequest<Consultation>("/api/consultations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(options.idempotencyKey
        ? { "Idempotency-Key": options.idempotencyKey }
        : {}),
    },
    body: JSON.stringify(input),
  });
}

/** PATCH /api/consultations/:id — reschedule or cancel a consultation. */
export function updateConsultationRequest(
  id: string,
  input: UpdateConsultationInput,
): Promise<ApiResult<Consultation>> {
  return apiRequest<Consultation>(`/api/consultations/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}
