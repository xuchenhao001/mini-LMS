import { enforceRateLimit } from "@/lib/api/rate-limit";
import {
  isAllowedOrigin,
  jsonBodyError,
  jsonError,
  jsonOk,
  readJsonBody,
  validationError,
} from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import { jsonRpcError } from "@/lib/api/rpc-error";
import {
  idParamSchema,
  updateConsultationSchema,
} from "@/lib/consultations/validation";
import {
  INVALID_LOCAL_TIME_MESSAGE,
  NONEXISTENT_LOCAL_TIME_MESSAGE,
} from "@/lib/scheduling/policy";
import { localStartToInstant } from "@/lib/scheduling/zoned";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * PATCH /api/consultations/:id
 *
 * Student self-service (delegates to audited database RPCs):
 *   * `{ "localStart": "YYYY-MM-DDTHH:mm", "timeZone": "<IANA zone>" }`
 *     reschedules an active scheduled consultation; the database re-checks org
 *     policy, the assigned tutor's availability/leave and overlap.
 *   * `{ "status": "cancelled" }` cancels an active consultation.
 *
 * Staff outcomes (completed / no_show / cancelled) are recorded through the
 * tutor or admin workflows, never through this student endpoint.
 */
export async function PATCH(request: Request, { params }: RouteParams) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const limited = await enforceRateLimit(
    auth.context.supabase,
    "consultation_update",
  );
  if (limited) return limited;

  const { id } = await params;
  const parsedId = idParamSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError("not_found", "Consultation not found.", 404);
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(
      body.reason,
      "Send a JSON body with either localStart and timeZone, or status.",
    );
  }

  const parsed = updateConsultationSchema.safeParse(body.value);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  const { supabase } = auth.context;

  if (
    parsed.data.localStart !== undefined &&
    parsed.data.timeZone !== undefined
  ) {
    const resolution = localStartToInstant(
      parsed.data.localStart,
      parsed.data.timeZone,
    );
    if (!resolution.ok) {
      const message =
        resolution.reason === "nonexistent"
          ? NONEXISTENT_LOCAL_TIME_MESSAGE
          : INVALID_LOCAL_TIME_MESSAGE;
      return jsonError("validation_error", message, 422, {
        localStart: [message],
      });
    }

    const { data, error } = await supabase.rpc("reschedule_consultation", {
      p_consultation_id: parsedId.data,
      p_scheduled_at: resolution.iso,
      p_time_zone: parsed.data.timeZone,
    });

    if (error) {
      console.error("PATCH consultation reschedule failed:", error.code, error.message);
      return jsonRpcError(
        error,
        "Could not reschedule the consultation. Try again.",
        "scheduledAt",
      );
    }

    return jsonOk(data);
  }

  const { data, error } = await supabase.rpc("cancel_consultation", {
    p_consultation_id: parsedId.data,
  });

  if (error) {
    console.error("PATCH consultation cancel failed:", error.code, error.message);
    return jsonRpcError(error, "Could not cancel the consultation. Try again.");
  }

  return jsonOk(data);
}
