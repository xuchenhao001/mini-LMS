import { jsonError, jsonOk } from "@/lib/api/http";
import { jsonRpcError } from "@/lib/api/rpc-error";
import { requireApiContext } from "@/lib/api/session";
import { uuidSchema } from "@/lib/operations/validation";

/**
 * GET /api/admin/cover/candidates?consultationId=…
 * Loads eligible replacement tutors for one cover item on demand so the cover
 * queue page never fans out one candidate query per visible row.
 */
export async function GET(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  const raw = new URL(request.url).searchParams.get("consultationId");
  const parsed = uuidSchema.safeParse(raw);
  if (!parsed.success) {
    return jsonError("validation_error", "Choose a valid consultation.", 422);
  }

  const { data, error } = await auth.context.supabase.rpc(
    "get_reassignment_candidates",
    { p_consultation_id: parsed.data },
  );
  if (error) {
    console.error(
      "GET /api/admin/cover/candidates failed:",
      error.code,
      error.message,
    );
    return jsonRpcError(error, "Could not load replacement tutors.");
  }

  return jsonOk({ candidates: data ?? [] });
}
