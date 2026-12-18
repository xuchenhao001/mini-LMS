import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/database.types";
import {
  DEFAULT_SCHEDULING_POLICY,
  schedulingPolicyFromRow,
  type SchedulingPolicy,
  type SchedulingSettingsRow,
} from "@/lib/scheduling/policy";

type Client = SupabaseClient<Database>;

/**
 * Loads the single organisation scheduling policy through the authenticated
 * RPC. Falls back to the migration defaults with a log if the lookup fails so
 * pages stay usable; the API maps policy violations itself and the database
 * trigger remains authoritative.
 */
export async function getSchedulingPolicy(
  supabase: Client,
  context = "page",
): Promise<SchedulingPolicy> {
  const { data, error } = await supabase.rpc("get_scheduling_settings");
  if (error || !data) {
    console.error(
      `Could not load scheduling settings (${context}):`,
      error?.message ?? "no row returned",
    );
    return DEFAULT_SCHEDULING_POLICY;
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | SchedulingSettingsRow
    | undefined;
  return row ? schedulingPolicyFromRow(row) : DEFAULT_SCHEDULING_POLICY;
}
