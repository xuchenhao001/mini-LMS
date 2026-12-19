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
  listConsultationsQuerySchema,
} from "@/lib/consultations/validation";
import {
  durationForPolicy,
  INVALID_LOCAL_TIME_MESSAGE,
  mapScheduleDatabaseError,
  NONEXISTENT_LOCAL_TIME_MESSAGE,
  validateBookingSchedule,
} from "@/lib/scheduling/policy";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { localStartToInstant } from "@/lib/scheduling/zoned";

const MAX_IDEMPOTENCY_KEY_LENGTH = 200;

/**
 * GET /api/consultations?limit=&offset=
 * Lists the consultations visible to the caller under RLS: own rows for a
 * student, assigned rows for a tutor, every row with consultation.read.all.
 * Ordered by scheduled time and paginated with offset/limit (default 50, max
 * 100). The response includes `pagination` so clients never rely on a silently
 * truncated list.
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
 *
 * Body: firstName, lastName, reason, tutorId, localStart
 * ("YYYY-MM-DDTHH:mm") and timeZone (IANA). The server resolves localStart in
 * timeZone to a UTC instant, applies the scheduling policy and persists the
 * instant plus timezone, duration and assigned tutor. The database trigger and
 * exclusion constraints re-check tutor availability/overlap. Send an optional
 * `Idempotency-Key` header to make retries safe.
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

  const rawIdempotencyKey = request.headers.get("idempotency-key")?.trim();
  if (rawIdempotencyKey && rawIdempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    return jsonError(
      "bad_request",
      `Idempotency-Key must be ${MAX_IDEMPOTENCY_KEY_LENGTH} characters or fewer.`,
      400,
    );
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(
      body.reason,
      "Send a JSON body with firstName, lastName, reason, tutorId, localStart and timeZone.",
    );
  }

  const parsed = createConsultationSchema.safeParse(body.value);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  const resolution = localStartToInstant(
    parsed.data.localStart,
    parsed.data.timeZone,
  );
  if (!resolution.ok) {
    const message =
      resolution.reason === "nonexistent"
        ? NONEXISTENT_LOCAL_TIME_MESSAGE
        : INVALID_LOCAL_TIME_MESSAGE;
    return jsonError("validation_error", message, 422, {
      localStart: [message],
    });
  }
  const scheduledAt = resolution.iso;

  const { supabase, user } = auth.context;
  const policy = await getSchedulingPolicy(supabase, "POST /api/consultations");
  const durationMinutes = durationForPolicy(policy);
  const issues = validateBookingSchedule({
    iso: scheduledAt,
    timeZone: parsed.data.timeZone,
    durationMinutes,
    policy,
  });
  if (issues.length > 0) {
    const message = issues[0].message;
    return jsonError("validation_error", message, 422, {
      scheduledAt: [message],
    });
  }

  if (rawIdempotencyKey) {
    const { data: replayRows, error: replayError } = await supabase.rpc(
      "get_idempotent_booking",
      { p_key: rawIdempotencyKey },
    );
    if (replayError) {
      console.error(
        "POST /api/consultations idempotency lookup failed:",
        replayError.message,
      );
      return jsonError(
        "internal_error",
        "Could not create the consultation. Try again.",
        500,
      );
    }
    const replay = Array.isArray(replayRows) ? replayRows[0] : replayRows;
    if (replay) {
      return jsonOk(replay, { status: 200 });
    }
  }

  const { data, error } = await supabase
    .from("consultations")
    .insert({
      student_id: user.id,
      first_name: parsed.data.firstName,
      last_name: parsed.data.lastName,
      reason: parsed.data.reason,
      scheduled_at: scheduledAt,
      time_zone: parsed.data.timeZone,
      duration_minutes: durationMinutes,
      assigned_tutor_id: parsed.data.tutorId,
    })
    .select("*")
    .single();

  if (error || !data) {
    console.error("POST /api/consultations failed:", error?.code, error?.message);
    if (error?.code === "42501") {
      return jsonError(
        "forbidden",
        "You do not have permission to book consultations.",
        403,
      );
    }
    const violation = mapScheduleDatabaseError(error);
    if (violation) {
      return jsonError(violation.code, violation.message, violation.status, {
        scheduledAt: [violation.message],
      });
    }
    if (error?.code === "23514" || error?.code === "23503") {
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

  if (rawIdempotencyKey) {
    const { error: rememberError } = await supabase.rpc(
      "remember_booking_idempotency_key",
      { p_key: rawIdempotencyKey, p_consultation_id: data.id },
    );
    if (rememberError) {
      console.error(
        "POST /api/consultations idempotency store failed:",
        rememberError.message,
      );
    }
  }

  return jsonOk(data, { status: 201 });
}
