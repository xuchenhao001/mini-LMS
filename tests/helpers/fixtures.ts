import type { AuthContext } from "@/lib/auth/session";
import type { ApiAuthResult } from "@/lib/api/session";
import {
  PERMISSIONS,
  type UserRole,
} from "@/lib/auth/permissions";
import type {
  Consultation,
  Profile,
  SessionUser,
} from "@/lib/consultations/types";

export const STUDENT_ID = "11111111-1111-4111-8111-111111111111";
export const OTHER_STUDENT_ID = "22222222-2222-4222-8222-222222222222";
export const ADMIN_ID = "33333333-3333-4333-8333-333333333333";
export const COORDINATOR_ID = "44444444-4444-4444-8444-444444444444";
export const TUTOR_ID = "55555555-5555-4555-8555-555555555555";
export const OTHER_TUTOR_ID = "66666666-6666-4666-8666-666666666666";
export const CONSULTATION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

/** Saturday 15 June 2030, 9:30 am Australia/Melbourne (within default policy). */
export const FUTURE_LOCAL_START = "2030-06-15T09:30";
export const FUTURE_TIME_ZONE = "Australia/Melbourne";
export const FUTURE_ISO = "2030-06-14T23:30:00.000Z";
export const FUTURE_ENDS_ISO = "2030-06-15T00:30:00.000Z";

const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  student: [
    PERMISSIONS.consultationBookOwn,
    PERMISSIONS.consultationReadOwn,
    PERMISSIONS.consultationManageOwn,
    PERMISSIONS.feedbackReadOwn,
    PERMISSIONS.feedbackSubmitOwn,
  ],
  tutor: [
    PERMISSIONS.consultationReadAssigned,
    PERMISSIONS.consultationManageAssigned,
    PERMISSIONS.scheduleReadOwn,
    PERMISSIONS.availabilityManageOwn,
    PERMISSIONS.leaveRequestOwn,
    PERMISSIONS.coverRequestOwn,
    PERMISSIONS.notesManageOwn,
    PERMISSIONS.feedbackReadTutorSummary,
  ],
  coordinator: [
    PERMISSIONS.teamScheduleRead,
    PERMISSIONS.leaveReview,
    PERMISSIONS.assignmentManage,
    PERMISSIONS.coverManage,
    PERMISSIONS.feedbackTriage,
  ],
  admin: [
    PERMISSIONS.consultationReadAll,
    PERMISSIONS.consultationReadBrief,
    PERMISSIONS.notesReadAll,
    PERMISSIONS.teamScheduleRead,
    PERMISSIONS.leaveReview,
    PERMISSIONS.assignmentManage,
    PERMISSIONS.coverManage,
    PERMISSIONS.feedbackTriage,
    PERMISSIONS.feedbackAnalyticsRead,
    PERMISSIONS.roleManage,
    PERMISSIONS.settingsManage,
    PERMISSIONS.auditRead,
  ],
};

export function permissionsForRoles(roles: UserRole[]): string[] {
  return [...new Set(roles.flatMap((role) => ROLE_PERMISSIONS[role] ?? []))];
}

export function makeProfile(
  role: UserRole = "student",
  overrides: Partial<Profile> = {},
): Profile {
  const id =
    role === "admin"
      ? ADMIN_ID
      : role === "coordinator"
        ? COORDINATOR_ID
        : role === "tutor"
          ? TUTOR_ID
          : STUDENT_ID;
  return {
    id,
    display_name: role === "admin" ? "Alex Morgan" : "Mia Chen",
    created_at: "2030-01-01T00:00:00.000Z",
    updated_at: "2030-01-01T00:00:00.000Z",
    ...overrides,
  };
}

export function makeUser(
  email: string | null = "mia.chen@example.com",
  id: string = STUDENT_ID,
): SessionUser {
  return { id, email };
}

export function makeConsultation(
  overrides: Partial<Consultation> = {},
): Consultation {
  const scheduledAt = overrides.scheduled_at ?? FUTURE_ISO;
  const duration = overrides.duration_minutes ?? 60;
  const endsAt =
    overrides.ends_at ??
    new Date(Date.parse(scheduledAt) + duration * 60_000).toISOString();
  return {
    id: CONSULTATION_ID,
    student_id: STUDENT_ID,
    first_name: "Mia",
    last_name: "Chen",
    reason: "Maths Methods 1/2 — calculus and SAC preparation.",
    scheduled_at: scheduledAt,
    ends_at: endsAt,
    time_zone: FUTURE_TIME_ZONE,
    duration_minutes: duration,
    status: "scheduled",
    assigned_tutor_id: TUTOR_ID,
    assigned_at: "2030-01-01T00:00:00.000Z",
    created_at: "2030-01-01T00:00:00.000Z",
    updated_at: "2030-01-01T00:00:00.000Z",
    ...overrides,
  };
}

/**
 * Builds an ApiAuthResult backed by the given fake Supabase client.
 */
export function makeAuthResult(options: {
  supabase: unknown;
  user?: SessionUser;
  role?: UserRole;
  roles?: UserRole[];
  permissions?: string[];
  email?: string | null;
}): ApiAuthResult {
  const roles = options.roles ?? [options.role ?? "student"];
  const user =
    options.user ??
    makeUser(
      options.email ??
        (roles.includes("tutor")
          ? "priya.nair@contour.example"
          : "mia.chen@example.com"),
      roles.includes("tutor") && !roles.includes("student") ? TUTOR_ID : STUDENT_ID,
    );
  const profileRow = makeProfile(roles[0] ?? "student", {
    id: user.id,
  });
  const context: AuthContext = {
    supabase: options.supabase as AuthContext["supabase"],
    user,
    profile: { ...profileRow, email: user.email },
    roles,
    permissions: options.permissions ?? permissionsForRoles(roles),
  };

  return { context, response: null };
}
