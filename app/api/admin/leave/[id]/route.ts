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
import {
  reviewLeaveSchema,
  uuidSchema,
} from "@/lib/operations/validation";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/** PATCH /api/admin/leave/:id — approve or decline a pending leave request. */
export async function PATCH(request: Request, { params }: RouteParams) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const limited = await enforceRateLimit(auth.context.supabase, "leave_request");
  if (limited) return limited;

  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    return jsonError("not_found", "Leave request not found.", 404);
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(body.reason, "Send a JSON body with decision.");
  }

  const parsed = reviewLeaveSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const { data: review, error } = await auth.context.supabase.rpc(
    "review_tutor_leave",
    {
      p_leave_id: parsedId.data,
      p_decision: parsed.data.decision,
      p_note: parsed.data.note,
    },
  );

  if (error) {
    console.error("PATCH /api/admin/leave failed:", error.code, error.message);
    return jsonRpcError(error, "Could not review the leave request. Try again.");
  }

  return jsonOk({ review });
}
