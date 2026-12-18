import {
  isAllowedOrigin,
  jsonBodyError,
  jsonError,
  jsonOk,
  readJsonBody,
  validationError,
} from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/api/rate-limit";
import { requireApiContext } from "@/lib/api/session";
import { assistantFeedbackSchema } from "@/lib/assistant/validation";

/**
 * POST /api/assistant/feedback
 *
 * Records a thumbs up/down on a brief-check result. Stores only the rating,
 * the response mode and the cited doc slugs (never the student's brief text).
 * Same-origin, rate limit (`assistant_feedback`) and strict Zod checks apply;
 * RLS restricts the insert to the caller's own row.
 */
export async function POST(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const limited = await enforceRateLimit(
    auth.context.supabase,
    "assistant_feedback",
  );
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(
      body.reason,
      "Send a JSON body with rating, mode and citationSlugs.",
    );
  }

  const parsed = assistantFeedbackSchema.safeParse(body.value);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  const { supabase, user } = auth.context;
  const { data, error } = await supabase
    .from("assistant_feedback")
    .insert({
      user_id: user.id,
      rating: parsed.data.rating === "up" ? 1 : -1,
      mode: parsed.data.mode,
      citation_slugs: parsed.data.citationSlugs,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error(
      "POST /api/assistant/feedback failed:",
      error?.code,
      error?.message,
    );
    return jsonError(
      "internal_error",
      "Could not save your feedback. Try again.",
      500,
    );
  }

  return jsonOk({ id: data.id }, { status: 201 });
}
