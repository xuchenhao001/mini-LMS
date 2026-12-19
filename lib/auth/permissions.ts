export type UserRole = "student" | "tutor" | "coordinator" | "admin";

export const ROLE_LABELS: Record<UserRole, string> = {
  student: "Student",
  tutor: "Tutor",
  coordinator: "Coordinator",
  admin: "Admin",
};

/**
 * Capability codes mirrored from the database `permissions` table. The
 * database mapping stays authoritative for RLS/RPCs; these constants keep
 * server guards, navigation and UI affordances type-safe.
 */
export const PERMISSIONS = {
  consultationBookOwn: "consultation.book.own",
  consultationReadOwn: "consultation.read.own",
  consultationManageOwn: "consultation.manage.own",
  consultationReadAssigned: "consultation.read.assigned",
  consultationManageAssigned: "consultation.manage.assigned",
  scheduleReadOwn: "schedule.read.own",
  availabilityManageOwn: "availability.manage.own",
  leaveRequestOwn: "leave.request.own",
  coverRequestOwn: "cover.request.own",
  notesManageOwn: "notes.manage.own",
  teamScheduleRead: "team_schedule.read",
  leaveReview: "leave.review",
  assignmentManage: "assignment.manage",
  coverManage: "cover.manage",
  consultationReadAll: "consultation.read.all",
  consultationReadBrief: "consultation.read.brief",
  notesReadAll: "notes.read.all",
  feedbackReadOwn: "feedback.read.own",
  feedbackSubmitOwn: "feedback.submit.own",
  feedbackReadTutorSummary: "feedback.read.tutor_summary",
  feedbackTriage: "feedback.triage",
  feedbackAnalyticsRead: "feedback.analytics.read",
  roleManage: "role.manage",
  settingsManage: "settings.manage",
  auditRead: "audit.read",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export function hasPermission(
  permissions: readonly string[] | undefined | null,
  permission: Permission,
): boolean {
  return Boolean(permissions?.includes(permission));
}

export function hasAnyPermission(
  permissions: readonly string[] | undefined | null,
  required: readonly Permission[],
): boolean {
  return required.some((permission) => hasPermission(permissions, permission));
}

/** First workspace a signed-in user can use, used as the guard redirect target. */
export function defaultHomePath(
  permissions: readonly string[] | undefined | null,
): string {
  if (
    hasAnyPermission(permissions, [
      PERMISSIONS.consultationReadOwn,
      PERMISSIONS.consultationBookOwn,
    ])
  ) {
    return "/dashboard";
  }
  if (
    hasAnyPermission(permissions, [
      PERMISSIONS.scheduleReadOwn,
      PERMISSIONS.availabilityManageOwn,
    ])
  ) {
    return "/tutor/schedule";
  }
  if (
    hasAnyPermission(permissions, [
      PERMISSIONS.teamScheduleRead,
      PERMISSIONS.assignmentManage,
      PERMISSIONS.coverManage,
      PERMISSIONS.leaveReview,
    ])
  ) {
    return "/admin/schedule";
  }
  if (hasPermission(permissions, PERMISSIONS.consultationReadAll)) {
    return "/admin";
  }
  return "/notifications";
}
