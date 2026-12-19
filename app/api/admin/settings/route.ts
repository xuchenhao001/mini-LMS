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
import { updateSchedulingSettingsSchema } from "@/lib/operations/validation";

/** PATCH /api/admin/settings — update the single organisation scheduling policy. */
export async function PATCH(request: Request) {
  const auth = await requireApiContext();
  if (auth.response) return auth.response;

  if (!isAllowedOrigin(request)) {
    return jsonError("forbidden", "Cross-origin requests are not allowed.", 403);
  }

  const limited = await enforceRateLimit(auth.context.supabase, "settings_update");
  if (limited) return limited;

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonBodyError(body.reason, "Send a JSON body with the scheduling policy.");
  }

  const parsed = updateSchedulingSettingsSchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  const input = parsed.data;
  const { data, error } = await auth.context.supabase.rpc(
    "update_scheduling_settings",
    {
      p_time_zone: input.timeZone,
      p_open_time: input.openTime,
      p_close_time: input.closeTime,
      p_open_weekdays: input.openWeekdays,
      p_min_notice_minutes: input.minNoticeMinutes,
      p_max_horizon_days: input.maxHorizonDays,
      p_default_duration_minutes: input.defaultDurationMinutes,
      p_min_duration_minutes: input.minDurationMinutes,
      p_max_duration_minutes: input.maxDurationMinutes,
      p_slot_step_minutes: input.slotStepMinutes,
    },
  );

  if (error) {
    console.error("PATCH /api/admin/settings failed:", error.code, error.message);
    return jsonRpcError(error, "Could not save scheduling settings. Try again.");
  }

  return jsonOk(data);
}
