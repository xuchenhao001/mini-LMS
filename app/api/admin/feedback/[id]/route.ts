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
import { feedbackTriageActionSchema } from "@/lib/feedback/validation";
import { uuidSchema } from "@/lib/operations/validation";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * PATCH /api/admin/feedback/:id
 * Triage actions on a feedback response or follow-up case: claim, mark
 * contacted, resolve, close, add an internal note, flag/unflag, void, or
 * reveal the student with a reason. Permissions and transition rules live in
 * the database RPCs; every sensitive action is audited there.
 */
export async function PATCH(request: Request, { params }: RouteParams) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError("not_found", "Feedback not found.", 404);
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(
      body.reason,
      "Send a JSON body with an action.",
    );
  }

  const parsed = feedbackTriageActionSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const limited = await enforceRateLimit(auth.context.supabase, "feedback_triage");
  if (limited) return limited;

  const { supabase } = auth.context;
  const feedbackId = parsedId.data;
  const action = parsed.data;
  const fallback = "Could not update this feedback. Try again.";
  let response: { data: unknown; error: { code?: string | null; message?: string | null; constraint?: string | null } | null };

  if (action.action === "reveal") {
    response = await supabase.rpc("reveal_feedback_student", {
      p_feedback_id: feedbackId,
      p_reason: action.reason,
    });
  } else if (action.action === "flag") {
    response = await supabase.rpc("set_feedback_flag", {
      p_feedback_id: feedbackId,
      p_flagged: true,
      p_reason: action.reason,
    });
  } else if (action.action === "unflag") {
    response = await supabase.rpc("set_feedback_flag", {
      p_feedback_id: feedbackId,
      p_flagged: false,
    });
  } else if (action.action === "void") {
    response = await supabase.rpc("void_consultation_feedback", {
      p_feedback_id: feedbackId,
      p_reason: action.reason,
    });
  } else if (action.action === "add_note") {
    response = await supabase.rpc("add_feedback_follow_up_note", {
      p_feedback_id: feedbackId,
      p_body: action.body,
    });
  } else {
    const resolutionCode =
      action.action === "resolve" || action.action === "close"
        ? action.resolutionCode
        : undefined;
    const note =
      action.action === "claim" ? undefined : action.note || undefined;
    response = await supabase.rpc("update_feedback_follow_up", {
      p_feedback_id: feedbackId,
      p_action: action.action,
      p_resolution_code: resolutionCode,
      p_resolution_note: note,
    });
  }

  if (response.error) {
    console.error(
      "PATCH /api/admin/feedback/:id failed:",
      action.action,
      response.error.code,
      response.error.message,
    );
    return jsonRpcError(response.error, fallback);
  }

  return jsonOk(response.data ?? { updated: true });
}
