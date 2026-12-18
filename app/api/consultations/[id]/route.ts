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
import {
  idParamSchema,
  isFutureInstant,
  isFutureScheduleViolation,
  PAST_SCHEDULE_MESSAGE,
  updateConsultationSchema,
} from "@/lib/consultations/validation";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * PATCH /api/consultations/:id
 *
 * Body (send exactly one):
 *   { "scheduledAt": "<ISO-8601 instant>" }  reschedule; status returns to scheduled
 *   { "status": "completed" | "scheduled" | "cancelled" }
 *
 * Rules:
 *   * Only the student who owns the row can change it. Admins are read-only.
 *   * Cancelled is terminal: a cancelled consultation returns 409 and is kept
 *     for history. Nothing in the API hard-deletes consultations.
 *   * A reschedule must be in the future and reopens the consultation as
 *     scheduled. "scheduled" on a completed row marks it incomplete.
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
      "Send a JSON body with either scheduledAt or status.",
    );
  }

  const parsed = updateConsultationSchema.safeParse(body.value);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  if (
    parsed.data.scheduledAt !== undefined &&
    !isFutureInstant(parsed.data.scheduledAt)
  ) {
    return jsonError("validation_error", PAST_SCHEDULE_MESSAGE, 422, {
      scheduledAt: [PAST_SCHEDULE_MESSAGE],
    });
  }

  const { supabase, user } = auth.context;

  // Read the current row through RLS. Students see only their own rows
  // (anything else is a 404); admins can see all rows, so ownership is checked
  // explicitly before attempting a write to keep admins read-only.
  const { data: current, error: readError } = await supabase
    .from("consultations")
    .select("id, student_id, status")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (readError) {
    console.error("PATCH consultation lookup failed:", readError.message);
    return jsonError(
      "internal_error",
      "Could not load the consultation. Try again.",
      500,
    );
  }

  if (!current) {
    return jsonError("not_found", "Consultation not found.", 404);
  }

  if (current.student_id !== user.id) {
    return jsonError(
      "forbidden",
      "Only the student who booked this consultation can change it.",
      403,
    );
  }

  if (current.status === "cancelled") {
    return jsonError(
      "conflict",
      "Cancelled consultations cannot be changed. Book a new consultation instead.",
      409,
    );
  }

  const updates = parsed.data.scheduledAt
    ? ({ scheduled_at: parsed.data.scheduledAt, status: "scheduled" } as const)
    : ({ status: parsed.data.status } as const);

  const { data: updated, error: updateError } = await supabase
    .from("consultations")
    .update(updates)
    .eq("id", parsedId.data)
    .eq("student_id", user.id)
    .neq("status", "cancelled")
    .select("*")
    .maybeSingle();

  if (updateError) {
    console.error("PATCH consultation update failed:", updateError.message);
    if (isFutureScheduleViolation(updateError)) {
      return jsonError("validation_error", PAST_SCHEDULE_MESSAGE, 422, {
        scheduledAt: [PAST_SCHEDULE_MESSAGE],
      });
    }
    if (updateError.code === "23514") {
      return jsonError(
        "validation_error",
        "Check the consultation details and try again.",
        422,
      );
    }
    return jsonError(
      "internal_error",
      "Could not update the consultation. Try again.",
      500,
    );
  }

  if (!updated) {
    // The row was cancelled or removed between the read and the write, or RLS
    // refused the update. Nothing was changed.
    return jsonError(
      "conflict",
      "This consultation can no longer be changed. Refresh the page and try again.",
      409,
    );
  }

  return jsonOk(updated);
}
