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
import { peopleActionSchema } from "@/lib/operations/validation";

/** PATCH /api/admin/people — grant/revoke roles, activate tutors, rename people. */
export async function PATCH(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const limited = await enforceRateLimit(auth.context.supabase, "person_manage");
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(body.reason, "Send a JSON body with an action.");
  }

  const parsed = peopleActionSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const { supabase } = auth.context;
  const input = parsed.data;
  let error: { code?: string; message?: string } | null = null;

  if (input.action === "grant_role") {
    ({ error } = await supabase.rpc("grant_role", {
      p_user_id: input.userId,
      p_role_code: input.role,
    }));
  } else if (input.action === "revoke_role") {
    ({ error } = await supabase.rpc("revoke_role", {
      p_user_id: input.userId,
      p_role_code: input.role,
    }));
  } else if (input.action === "set_tutor_active") {
    ({ error } = await supabase.rpc("admin_set_tutor_active", {
      p_user_id: input.userId,
      p_active: input.active,
    }));
  } else {
    ({ error } = await supabase.rpc("admin_set_display_name", {
      p_user_id: input.userId,
      p_display_name: input.displayName,
    }));
  }

  if (error) {
    console.error("PATCH /api/admin/people failed:", error.code, error.message);
    return jsonRpcError(error, "Could not update people. Try again.");
  }

  const { data: person, error: readError } = await supabase.rpc(
    "admin_get_person",
    { p_user_id: input.userId },
  );
  if (readError) {
    console.error(
      "PATCH /api/admin/people follow-up read failed:",
      readError.code,
      readError.message,
    );
    return jsonOk({ person: null });
  }

  return jsonOk({ person });
}
