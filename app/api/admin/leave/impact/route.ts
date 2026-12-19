import { jsonError, jsonOk } from "@/lib/api/http";
import { jsonRpcError } from "@/lib/api/rpc-error";
import { requireApiContext } from "@/lib/api/session";
import { uuidSchema } from "@/lib/operations/validation";

/**
 * GET /api/admin/leave/impact?tutorId=…&startsAt=…&endsAt=…
 * Previews which future scheduled consultations fall inside a leave range and
 * how many would receive new cover requests. The RPC checks leave.review.
 */
export async function GET(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  const search = new URL(request.url).searchParams;
  const tutor = uuidSchema.safeParse(search.get("tutorId"));
  const startsAt = search.get("startsAt");
  const endsAt = search.get("endsAt");

  if (
    !tutor.success ||
    !startsAt ||
    !endsAt ||
    Number.isNaN(Date.parse(startsAt)) ||
    Number.isNaN(Date.parse(endsAt))
  ) {
    return jsonError(
      "validation_error",
      "Choose a tutor, start and end to preview affected sessions.",
      422,
    );
  }

  const { data, error } = await auth.context.supabase.rpc("get_leave_impact", {
    p_tutor_id: tutor.data,
    p_starts_at: startsAt,
    p_ends_at: endsAt,
  });
  if (error) {
    console.error("GET /api/admin/leave/impact failed:", error.code, error.message);
    return jsonRpcError(error, "Could not check affected sessions.");
  }

  return jsonOk({ impact: data });
}
