import {
  isAllowedOrigin,
  jsonBodyError,
  jsonError,
  jsonOk,
  readJsonBody,
  validationError,
} from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { jsonRpcError } from "@/lib/api/rpc-error";
import { requireApiContext } from "@/lib/api/session";
import { saveFeedbackSchema } from "@/lib/feedback/validation";
import { uuidSchema } from "@/lib/operations/validation";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * PUT /api/consultations/:id/feedback
 * Saves a student's own feedback for a completed consultation. The RPC checks
 * ownership, status, the 14-day response window, the 7-day edit window and any
 * active follow-up case. Sending a second time updates the response.
 */
export async function PUT(request: Request, { params }: RouteParams) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError("not_found", "Consultation not found.", 404);
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(
      body.reason,
      "Send a JSON body with outcome, reasonCodes, comment and followUpRequested.",
    );
  }

  const parsed = saveFeedbackSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const limited = await enforceRateLimit(auth.context.supabase, "feedback_save");
  if (limited) return limited;

  const { supabase } = auth.context;
  const { data, error } = await supabase.rpc("save_consultation_feedback", {
    p_consultation_id: parsedId.data,
    p_outcome: parsed.data.outcome,
    p_reason_codes: parsed.data.reasonCodes,
    p_comment: parsed.data.comment || undefined,
    p_follow_up_requested: parsed.data.followUpRequested,
  });

  if (error) {
    console.error("PUT /api/consultations/:id/feedback failed:", error.code, error.message);
    return jsonRpcError(error, "Could not save your feedback. Try again.");
  }

  return jsonOk(data);
}
