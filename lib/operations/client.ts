import { apiRequest, type ApiResult } from "@/lib/consultations/client";
import type { AvailabilityRule } from "@/lib/operations/types";

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export function saveAvailabilityRequest(
  rules: AvailabilityRule[],
): Promise<ApiResult<{ updated: boolean }>> {
  return apiRequest("/api/tutor/availability", jsonInit("PUT", { rules }));
}

export function requestLeaveRequest(input: {
  startsAt: string;
  endsAt: string;
  kind: "planned" | "sick" | "other";
  note?: string;
}): Promise<ApiResult<{ id: string }>> {
  return apiRequest("/api/tutor/leave", jsonInit("POST", input));
}

export function cancelLeaveRequest(
  id: string,
): Promise<ApiResult<{ cancelled: boolean }>> {
  return apiRequest(`/api/tutor/leave/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function tutorConsultationActionRequest(
  id: string,
  input:
    | { action: "outcome"; status: "completed" | "no_show" | "cancelled" }
    | { action: "request_cover"; note?: string }
    | { action: "add_note"; body: string },
): Promise<ApiResult<unknown>> {
  return apiRequest(
    `/api/tutor/consultations/${encodeURIComponent(id)}`,
    jsonInit("PATCH", input),
  );
}

export function reassignConsultationRequest(
  id: string,
  input: { tutorId: string; reason?: string },
): Promise<ApiResult<unknown>> {
  return apiRequest(
    `/api/consultations/${encodeURIComponent(id)}/assignment`,
    jsonInit("POST", input),
  );
}

export function adminCreateLeaveRequest(input: {
  tutorId: string;
  startsAt: string;
  endsAt: string;
  kind: "planned" | "sick" | "other";
  note?: string;
}): Promise<ApiResult<{ id: string }>> {
  return apiRequest("/api/admin/leave", jsonInit("POST", input));
}

export function reviewLeaveRequest(
  id: string,
  decision: "approved" | "declined",
): Promise<ApiResult<{ reviewed: boolean }>> {
  return apiRequest(
    `/api/admin/leave/${encodeURIComponent(id)}`,
    jsonInit("PATCH", { decision }),
  );
}

export function peopleActionRequest(
  input:
    | { action: "grant_role"; userId: string; role: string }
    | { action: "revoke_role"; userId: string; role: string }
    | { action: "set_tutor_active"; userId: string; active: boolean }
    | { action: "set_display_name"; userId: string; displayName: string },
): Promise<ApiResult<{ updated: boolean }>> {
  return apiRequest("/api/admin/people", jsonInit("PATCH", input));
}

export function updateSettingsRequest(input: {
  timeZone: string;
  openTime: string;
  closeTime: string;
  openWeekdays: number[];
  minNoticeMinutes: number;
  maxHorizonDays: number;
  defaultDurationMinutes: number;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  slotStepMinutes: number;
}): Promise<ApiResult<unknown>> {
  return apiRequest("/api/admin/settings", jsonInit("PATCH", input));
}

export function markNotificationsReadRequest(): Promise<
  ApiResult<{ updated: number }>
> {
  return apiRequest("/api/notifications/read", { method: "POST" });
}
