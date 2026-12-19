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
import { replaceAvailabilitySchema } from "@/lib/operations/validation";

/** PUT /api/tutor/availability — replace the caller's recurring weekly windows. */
export async function PUT(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const limited = await enforceRateLimit(
    auth.context.supabase,
    "availability_update",
  );
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(
      body.reason,
      "Send a JSON body with a rules array.",
    );
  }

  const parsed = replaceAvailabilitySchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const { error } = await auth.context.supabase.rpc("replace_my_availability", {
    p_rules: parsed.data.rules,
  });

  if (error) {
    console.error("PUT /api/tutor/availability failed:", error.code, error.message);
    return jsonRpcError(error, "Could not save availability. Try again.");
  }

  return jsonOk({ updated: true });
}
