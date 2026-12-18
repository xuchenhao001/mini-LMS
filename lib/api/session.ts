import type { NextResponse } from "next/server";

import { getAuthContext, type AuthContext } from "@/lib/auth/session";
import { jsonError } from "@/lib/api/http";

export type ApiAuthResult =
  | { context: AuthContext; response: null }
  | { context: null; response: NextResponse };

/**
 * Route Handler guard. Returns either the authenticated context (verified JWT
 * claims + RLS-scoped Supabase client + profile) or a ready-to-return JSON
 * error response.
 */
export async function requireApiContext(): Promise<ApiAuthResult> {
  try {
    const context = await getAuthContext();
    if (!context) {
      return {
        context: null,
        response: jsonError(
          "unauthenticated",
          "Sign in to continue.",
          401,
        ),
      };
    }
    return { context, response: null };
  } catch (error) {
    console.error("API auth context failed:", error);
    return {
      context: null,
      response: jsonError(
        "internal_error",
        "Could not verify your session. Try signing in again.",
        500,
      ),
    };
  }
}
