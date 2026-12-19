import { describe, expect, it } from "vitest";

import {
  PERMISSIONS,
  ROLE_LABELS,
  defaultHomePath,
  hasAnyPermission,
  hasPermission,
} from "@/lib/auth/permissions";
import { permissionsForRoles } from "@/tests/helpers/fixtures";

describe("RBAC permission helpers", () => {
  it("exposes the four composable role labels", () => {
    expect(ROLE_LABELS).toEqual({
      student: "Student",
      tutor: "Tutor",
      coordinator: "Coordinator",
      admin: "Admin",
    });
  });

  it("checks capability codes rather than role names", () => {
    const tutorPermissions = permissionsForRoles(["tutor"]);
    expect(hasPermission(tutorPermissions, PERMISSIONS.scheduleReadOwn)).toBe(true);
    expect(hasPermission(tutorPermissions, PERMISSIONS.roleManage)).toBe(false);
    expect(hasAnyPermission(tutorPermissions, [PERMISSIONS.roleManage, PERMISSIONS.leaveRequestOwn])).toBe(
      true,
    );
    expect(hasPermission(undefined, PERMISSIONS.scheduleReadOwn)).toBe(false);
  });

  it("merges additive role bundles without duplicating permissions", () => {
    const both = permissionsForRoles(["student", "tutor", "student"]);
    expect(both).toContain(PERMISSIONS.consultationReadOwn);
    expect(both).toContain(PERMISSIONS.consultationReadAssigned);
    expect(new Set(both).size).toBe(both.length);
  });

  it.each([
    [["student"], "/dashboard"],
    [["tutor"], "/tutor/schedule"],
    [["coordinator"], "/admin/schedule"],
    [["admin"], "/admin/schedule"],
    [["student", "tutor"], "/dashboard"],
    [["coordinator", "admin"], "/admin/schedule"],
    [[], "/notifications"],
  ] as const)("chooses %j home as %s", (roles, expected) => {
    expect(defaultHomePath(permissionsForRoles([...roles]))).toBe(expected);
  });

  it("falls back safely when no known permission is present", () => {
    expect(defaultHomePath(["unknown.permission"])).toBe("/notifications");
    expect(defaultHomePath(null)).toBe("/notifications");
  });
});
