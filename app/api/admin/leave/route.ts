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
import { adminCreateLeaveSchema } from "@/lib/operations/validation";

/** POST /api/admin/leave — record approved leave for a tutor directly. */
export async function POST(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const limited = await enforceRateLimit(auth.context.supabase, "leave_request");
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(
      body.reason,
      "Send a JSON body with tutorId, startsAt, endsAt, kind and optional note.",
    );
  }

  const parsed = adminCreateLeaveSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const { data, error } = await auth.context.supabase.rpc(
    "admin_create_tutor_leave",
    {
      p_tutor_id: parsed.data.tutorId,
      p_starts_at: parsed.data.startsAt,
      p_ends_at: parsed.data.endsAt,
      p_kind: parsed.data.kind,
      p_note: parsed.data.note,
    },
  );

  if (error) {
    console.error("POST /api/admin/leave failed:", error.code, error.message);
    return jsonRpcError(error, "Could not record leave. Try again.");
  }

  return jsonOk({ id: data }, { status: 201 });
}
