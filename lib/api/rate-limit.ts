import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextResponse } from "next/server";

import { jsonError } from "@/lib/api/http";
import type { Database } from "@/lib/supabase/database.types";

type RateLimitAction =
  | "consultation_create"
  | "consultation_update"
  | "assistant_brief"
  | "assistant_feedback"
  | "leave_request"
  | "cover_request"
  | "consultation_outcome"
  | "assignment"
  | "availability_update"
  | "person_manage"
  | "settings_update"
  | "notes_write"
  | "feedback_save"
  | "feedback_triage";

/**
 * Consumes one unit of the signed-in user's fixed-window quota through the
 * `consume_rate_limit` database function (atomic across server instances and
 * keyed to `auth.uid()`). Returns a ready-to-return 429 response when the
 * quota is exhausted, or null when the request may proceed.
 */
export async function enforceRateLimit(
  supabase: SupabaseClient<Database>,
  action: RateLimitAction,
): Promise<NextResponse | null> {
  const { data, error } = await supabase.rpc("consume_rate_limit", {
    p_action: action,
  });

  if (error) {
    // Fail open: writes remain guarded by RLS, column grants and constraints.
    console.error(`Rate limit check failed (${action}):`, error.message);
    return null;
  }

  if (data === true) return null;

  return jsonError(
    "rate_limited",
    "Too many requests. Wait a few minutes and try again.",
    429,
    undefined,
    { "Retry-After": "300" },
  );
}
