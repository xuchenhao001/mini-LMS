import {
  isAllowedOrigin,
  jsonError,
  jsonOk,
} from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";

/** POST /api/notifications/read — mark all of the caller's notifications read. */
export async function POST(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const { data, error } = await auth.context.supabase.rpc("mark_notifications_read");

  if (error) {
    console.error("POST /api/notifications/read failed:", error.message);
    return jsonError(
      "internal_error",
      "Could not update notifications. Try again.",
      500,
    );
  }

  return jsonOk({ updated: data ?? 0 });
}
