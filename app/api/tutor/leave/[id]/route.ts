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

/** DELETE /api/tutor/leave/:id — cancel the caller's own future leave request. */
export async function DELETE(request: Request, { params }: RouteParams) {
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

  const { error } = await auth.context.supabase.rpc("cancel_tutor_leave", {
    p_leave_id: parsedId.data,
  });

  if (error) {
    console.error("DELETE /api/tutor/leave failed:", error.code, error.message);
    return jsonRpcError(error, "Could not cancel leave. Try again.");
  }

  return jsonOk({ cancelled: true });
}
