import {
  isAllowedOrigin,
  jsonError,
  jsonOk,
} from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { jsonRpcError } from "@/lib/api/rpc-error";
import { requireApiContext } from "@/lib/api/session";
import { uuidSchema } from "@/lib/operations/validation";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * POST /api/consultations/:id/feedback/dismiss
 * Hides a pending feedback prompt for the caller's own consultation. It does
 * not submit feedback or stop the student returning to the feedback page.
 */
export async function POST(request: Request, { params }: RouteParams) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError("not_found", "Feedback request not found.", 404);
  }

  const limited = await enforceRateLimit(auth.context.supabase, "feedback_save");
  if (limited) return limited;

  const { data, error } = await auth.context.supabase.rpc(
    "dismiss_my_feedback_invite",
    { p_consultation_id: parsedId.data },
  );

  if (error) {
    console.error(
      "POST /api/consultations/:id/feedback/dismiss failed:",
      error.code,
      error.message,
    );
    return jsonRpcError(error, "Could not dismiss this feedback request. Try again.");
  }

  return jsonOk({ dismissed: data === true });
}
