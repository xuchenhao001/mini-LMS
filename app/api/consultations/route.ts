import {
  jsonError,
  jsonOk,
  readJsonBody,
  validationError,
} from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import {
  createConsultationSchema,
  isFutureInstant,
  PAST_SCHEDULE_MESSAGE,
} from "@/lib/consultations/validation";

/**
 * GET /api/consultations
 * Lists the consultations visible to the caller under RLS: the caller's own
 * rows for a student, every row for an admin. Ordered by scheduled time.
 */
export async function GET() {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  const { supabase } = auth.context;

  const { data, error } = await supabase
    .from("consultations")
    .select("*")
    .order("scheduled_at", { ascending: true });

  if (error) {
    console.error("GET /api/consultations failed:", error.message);
    return jsonError(
      "internal_error",
      "Could not load consultations. Try again.",
      500,
    );
  }

  return jsonOk(data);
}

/**
 * POST /api/consultations
 * Books a consultation for the authenticated user. The owner is derived from
 * the verified session; any client-supplied student id is never read.
 */
export async function POST(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonError(
      "bad_request",
      "Send a JSON body with firstName, lastName, reason and scheduledAt.",
      400,
    );
  }

  const parsed = createConsultationSchema.safeParse(body.value);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  if (!isFutureInstant(parsed.data.scheduledAt)) {
    return jsonError("validation_error", PAST_SCHEDULE_MESSAGE, 422, {
      scheduledAt: [PAST_SCHEDULE_MESSAGE],
    });
  }

  const { supabase, user } = auth.context;

  const { data, error } = await supabase
    .from("consultations")
    .insert({
      student_id: user.id,
      first_name: parsed.data.firstName,
      last_name: parsed.data.lastName,
      reason: parsed.data.reason,
      scheduled_at: parsed.data.scheduledAt,
    })
    .select("*")
    .single();

  if (error || !data) {
    console.error("POST /api/consultations failed:", error?.code, error?.message);
    if (error?.code === "23514") {
      return jsonError(
        "validation_error",
        "Check the consultation details and try again.",
        422,
      );
    }
    return jsonError(
      "internal_error",
      "Could not create the consultation. Try again.",
      500,
    );
  }

  return jsonOk(data, { status: 201 });
}
