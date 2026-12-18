import { enforceRateLimit } from "@/lib/api/rate-limit";
import {
  isAllowedOrigin,
  jsonBodyError,
  jsonError,
  jsonOk,
  readJsonBody,
  validationError,
} from "@/lib/api/http";
import { requireApiContext } from "@/lib/api/session";
import {
  createConsultationSchema,
  isFutureInstant,
  isFutureScheduleViolation,
  listConsultationsQuerySchema,
  PAST_SCHEDULE_MESSAGE,
} from "@/lib/consultations/validation";

/**
 * GET /api/consultations?limit=&offset=
 * Lists the consultations visible to the caller under RLS: the caller's own
 * rows for a student, every row for an admin. Ordered by scheduled time and
 * paginated with offset/limit (default 50, max 100). The response includes
 * `pagination: { limit, offset, total, hasMore }` so clients never rely on a
 * silently truncated list.
 */
export async function GET(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  const searchParams = new URL(request.url).searchParams;
  const queryInput: Record<string, string> = {};
  const limitParam = searchParams.get("limit")?.trim();
  const offsetParam = searchParams.get("offset")?.trim();
  // Empty values (`?limit=&offset=`) are treated as absent and use defaults.
  if (limitParam) queryInput.limit = limitParam;
  if (offsetParam) queryInput.offset = offsetParam;

  const parsedQuery = listConsultationsQuerySchema.safeParse(queryInput);
  if (!parsedQuery.success) {
    return validationError(parsedQuery.error);
  }

  const { limit, offset } = parsedQuery.data;
  const { supabase } = auth.context;

  const { data, error, count } = await supabase
    .from("consultations")
    .select("*", { count: "exact" })
    .order("scheduled_at", { ascending: true })
    .order("id", { ascending: true })
    .range(offset, offset + limit - 1);

  if (error?.code === "PGRST103") {
    // PostgREST answers 416 ("Requested range not satisfiable") when offset is
    // at or past the end of the result set. Report an empty page with the real
    // total from a count-only query instead of treating it as a server error.
    const { count: totalCount, error: countError } = await supabase
      .from("consultations")
      .select("id", { count: "exact", head: true });

    if (countError) {
      console.error(
        "GET /api/consultations count fallback failed:",
        countError.message,
      );
      return jsonError(
        "internal_error",
        "Could not load consultations. Try again.",
        500,
      );
    }

    return jsonOk([], {
      pagination: {
        limit,
        offset,
        total: totalCount ?? 0,
        hasMore: false,
      },
    });
  }

  if (error) {
    console.error("GET /api/consultations failed:", error.message);
    return jsonError(
      "internal_error",
      "Could not load consultations. Try again.",
      500,
    );
  }

  const rows = data ?? [];
  const total = count ?? rows.length;

  return jsonOk(rows, {
    pagination: {
      limit,
      offset,
      total,
      hasMore: offset + rows.length < total,
    },
  });
}

/**
 * POST /api/consultations
 * Books a consultation for the authenticated user. The owner is derived from
 * the verified session; any client-supplied student id is never read.
 */
export async function POST(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const limited = await enforceRateLimit(
    auth.context.supabase,
    "consultation_create",
  );
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(
      body.reason,
      "Send a JSON body with firstName, lastName, reason and scheduledAt.",
    );
  }

  const parsed = createConsultationSchema.safeParse(body.value);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  if (!isFutureInstant(parsed.data.scheduledAt)) {
    return jsonError("validation_error", PAST_SCHEDULE_MESSAGE, 422, {
      scheduledAt: [PAST_SCHEDULE_MESSAGE],
    });
  }

  const { supabase, user } = auth.context;

  const { data, error } = await supabase
    .from("consultations")
    .insert({
      student_id: user.id,
      first_name: parsed.data.firstName,
      last_name: parsed.data.lastName,
      reason: parsed.data.reason,
      scheduled_at: parsed.data.scheduledAt,
    })
    .select("*")
    .single();

  if (error || !data) {
    console.error("POST /api/consultations failed:", error?.code, error?.message);
    if (isFutureScheduleViolation(error)) {
      return jsonError("validation_error", PAST_SCHEDULE_MESSAGE, 422, {
        scheduledAt: [PAST_SCHEDULE_MESSAGE],
      });
    }
    if (error?.code === "23514") {
      return jsonError(
        "validation_error",
        "Check the consultation details and try again.",
        422,
      );
    }
    return jsonError(
      "internal_error",
      "Could not create the consultation. Try again.",
      500,
    );
  }

  return jsonOk(data, { status: 201 });
}
