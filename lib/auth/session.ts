import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import {
  defaultHomePath,
  hasPermission,
  type Permission,
  type UserRole,
} from "@/lib/auth/permissions";
import type {
  AuthenticatedProfile,
  AuthAccess,
  Profile,
  SessionUser,
} from "@/lib/consultations/types";

export type AuthContext = {
  supabase: SupabaseClient<Database>;
  user: SessionUser;
  profile: AuthenticatedProfile;
  roles: UserRole[];
  permissions: string[];
};

/**
 * Decodes the verified identity from a request-scoped client's claims. Uses
 * `auth.getClaims()` so the JWT signature is checked; `getSession()` alone is
 * never trusted for auth. Returns null when there is no valid session.
 */
async function getVerifiedUser(
  supabase: SupabaseClient<Database>,
): Promise<SessionUser | null> {
  const { data, error } = await supabase.auth.getClaims();
  if (error) return null;

  const claims = data?.claims;
  if (!claims?.sub) return null;

  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
  };
}

/** Returns the verified session user, or null. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = await createClient();
  return getVerifiedUser(supabase);
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function parseAccess(value: unknown): AuthAccess {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { roles: [], permissions: [] };
  }
  const record = value as Record<string, unknown>;
  return {
    roles: stringArray(record.roles) as UserRole[],
    permissions: stringArray(record.permissions),
  };
}

/**
 * Full server-side request context: verified user, RLS-scoped Supabase client,
 * profile row and the caller's RBAC roles + permissions from the database.
 *
 * Memoised with React `cache()` so the layout and page guards (which render
 * concurrently) share one claims verification and one access lookup per
 * request. Never cached across requests, so role revocation applies on the
 * next request.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const supabase = await createClient();
  const user = await getVerifiedUser(supabase);
  if (!user) return null;

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<Profile>();

  if (profileError) {
    console.error("Could not load profile:", profileError.message);
    throw new Error("Could not load your profile.");
  }

  if (!profile) {
    throw new Error(
      "Your account has no profile row. Run the Supabase migrations so the profile trigger is installed.",
    );
  }

  const { data: accessData, error: accessError } = await supabase.rpc(
    "get_my_access",
  );

  if (accessError) {
    console.error("Could not load access:", accessError.message);
    throw new Error("Could not load your access.");
  }

  const access = parseAccess(accessData);

  return {
    supabase,
    user,
    profile: { ...profile, email: user.email },
    roles: access.roles,
    permissions: access.permissions,
  };
});

/** Layout/page guard: redirects signed-out visitors to /login. */
export async function requireProfile(): Promise<AuthContext> {
  const context = await getAuthContext();
  if (!context) redirect("/login");
  return context;
}

/**
 * Capability guard for pages: callers without the permission are redirected to
 * their first usable workspace. RLS/RPCs remain the final authority.
 */
export async function requirePermission(
  permission: Permission,
): Promise<AuthContext> {
  const context = await requireProfile();
  if (!hasPermission(context.permissions, permission)) {
    redirect(defaultHomePath(context.permissions));
  }
  return context;
}

export async function requireAnyPermission(
  permissions: readonly Permission[],
): Promise<AuthContext> {
  const context = await requireProfile();
  if (!permissions.some((permission) => hasPermission(context.permissions, permission))) {
    redirect(defaultHomePath(context.permissions));
  }
  return context;
}
