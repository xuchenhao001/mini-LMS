// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AppNav } from "@/components/app/app-nav";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { permissionsForRoles } from "@/tests/helpers/fixtures";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth/actions", () => ({
  signOutAction: vi.fn(),
}));

describe("AppNav role-scoped navigation", () => {
  it("shows student and tutor workspaces for a tutor without admin links", () => {
    render(
      <AppNav
        email="priya.nair@contour.example"
        roles={["tutor"]}
        permissions={permissionsForRoles(["tutor"])}
      />,
    );

    expect(screen.getAllByRole("link", { name: "My schedule" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Availability" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Leave & cover" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Student feedback" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "All consultations" })).toBeNull();
    expect(screen.queryByRole("link", { name: "People & roles" })).toBeNull();
    expect(screen.getAllByText("Tutor").length).toBeGreaterThan(0);
    expect(screen.queryByText("Dashboard")).toBeNull();
  });

  it("shows operations links but no role administration for a coordinator", () => {
    render(
      <AppNav
        email="coordinator@contour.example"
        roles={["coordinator"]}
        permissions={permissionsForRoles(["coordinator"])}
      />,
    );

    expect(screen.getAllByRole("link", { name: "Team schedule" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Cover queue" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Leave requests" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Student feedback" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "People & roles" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Audit log" })).toBeNull();
  });

  it("shows administration links, combined role badges and the unread notification count", () => {
    render(
      <AppNav
        email="admin@contour.example"
        roles={["admin", "student"]}
        permissions={permissionsForRoles(["admin", "student"])}
        unreadCount={3}
      />,
    );

    expect(screen.getAllByRole("link", { name: "People & roles" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Settings" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Audit log" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Student feedback" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Book consultation" }).length).toBeGreaterThan(0);
    const notificationLink = screen.getAllByRole("link", { name: /Notifications/ })[0];
    expect(within(notificationLink).getByText("3")).toBeInTheDocument();
    expect(screen.getAllByText("Admin").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Student").length).toBeGreaterThan(0);
  });

  it("hides notification badge zero and capability-based student links when absent", () => {
    render(
      <AppNav
        email="student@example.com"
        roles={["student"]}
        permissions={[PERMISSIONS.consultationReadOwn]}
        unreadCount={0}
      />,
    );
    expect(screen.getAllByRole("link", { name: "Dashboard" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Book consultation" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Student feedback" })).toBeNull();
    const notificationLink = screen.getAllByRole("link", { name: "Notifications" })[0];
    expect(within(notificationLink).queryByText("0")).toBeNull();
  });
});
