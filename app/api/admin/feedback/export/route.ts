import { jsonError } from "@/lib/api/http";
import { jsonRpcError } from "@/lib/api/rpc-error";
import { requireApiContext } from "@/lib/api/session";
import { PERMISSIONS, hasPermission } from "@/lib/auth/permissions";
import { parseFeedbackDays } from "@/lib/feedback/taxonomy";
import type { TutorAnalyticsRow } from "@/lib/feedback/types";
import { uuidSchema } from "@/lib/operations/validation";

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function toNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * GET /api/admin/feedback/export?days=&tutorId=
 * Downloads the aggregated feedback summary as CSV. It never includes
 * comments, student identities, or unsuppressed small-cohort outcomes.
 */
export async function GET(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!hasPermission(auth.context.permissions, PERMISSIONS.feedbackAnalyticsRead)) {
    return jsonError(
      "forbidden",
      "You do not have permission to export feedback analytics.",
      403,
    );
  }

  const params = new URL(request.url).searchParams;
  const days = parseFeedbackDays(params.get("days") ?? undefined);
  const tutorRaw = params.get("tutorId")?.trim();
  let tutorId: string | undefined;
  if (tutorRaw) {
    const parsedTutor = uuidSchema.safeParse(tutorRaw);
    if (!parsedTutor.success) {
      return jsonError("validation_error", "Choose a valid tutor.", 422, {
        tutorId: ["Choose a valid tutor."],
      });
    }
    tutorId = parsedTutor.data;
  }

  const { data, error } = await auth.context.supabase.rpc("get_feedback_analytics", {
    p_days: days,
    p_tutor_id: tutorId,
  });
  if (error) {
    console.error("GET /api/admin/feedback/export failed:", error.code, error.message);
    return jsonRpcError(error, "Could not export feedback analytics. Try again.");
  }

  const root =
    typeof data === "object" && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};
  const generatedAt = typeof root.generated_at === "string" ? root.generated_at : "";
  const timeZone = typeof root.time_zone === "string" ? root.time_zone : "UTC";
  const rows = Array.isArray(root.by_tutor)
    ? (root.by_tutor as TutorAnalyticsRow[])
    : [];

  const header = [
    "generated_at",
    "period_days",
    "time_zone",
    "tutor",
    "tutor_id",
    "eligible_consultations",
    "responses",
    "response_rate_pct",
    "outcomes_suppressed",
    "yes",
    "partly",
    "not_yet",
    "active_follow_ups",
  ];

  const lines = [header.map(csvCell).join(",")];
  for (const row of rows) {
    const eligible = toNumber(row.eligible_count) ?? 0;
    const responses = toNumber(row.response_count) ?? 0;
    const outcomes = row.outcomes;
    const responseRate =
      eligible > 0 ? Math.round((responses / eligible) * 1000) / 10 : null;
    lines.push(
      [
        generatedAt,
        days,
        timeZone,
        row.tutor_name,
        row.tutor_id,
        eligible,
        responses,
        responseRate,
        row.suppressed === true,
        outcomes ? outcomes.solved : "",
        outcomes ? outcomes.partly : "",
        outcomes ? outcomes.not_solved : "",
        toNumber(row.active_follow_ups) ?? 0,
      ]
        .map(csvCell)
        .join(","),
    );
  }

  const csv = `${lines.join("\r\n")}\r\n`;
  const filename = `feedback-summary-${days}d${tutorId ? "-tutor" : ""}.csv`;

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
