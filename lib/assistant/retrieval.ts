import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/database.types";
import {
  selectSources,
  type RetrievedChunkRow,
  type SelectedSource,
} from "./sources";

const RETRIEVAL_LIMIT = 12;

/**
 * Runs the curated full-text search as the signed-in user (security invoker
 * RPC under RLS). A failed search never blocks the brief check: the route
 * logs it and answers in fallback mode without sources.
 */
export async function retrieveSources(
  supabase: SupabaseClient<Database>,
  brief: string,
): Promise<SelectedSource[]> {
  const { data, error } = await supabase.rpc("search_knowledge_chunks", {
    p_query: brief,
    p_limit: RETRIEVAL_LIMIT,
  });

  if (error) {
    console.error("Assistant knowledge search failed:", error.message);
    return [];
  }

  return selectSources((data ?? []) as RetrievedChunkRow[]);
}
