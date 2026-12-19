"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";
import {
  Bell,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Clock,
  Inbox,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquareText,
  ScrollText,
  Settings,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";

import { BrandLogo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { signOutAction } from "@/lib/auth/actions";
import {
  hasAnyPermission,
  hasPermission,
  PERMISSIONS,
  ROLE_LABELS,
  type UserRole,
} from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  isActive: (pathname: string) => boolean;
};

type NavSection = {
  label: string;
  items: NavItem[];
};

function getNavSections(
  permissions: readonly string[],
  unreadCount: number,
): NavSection[] {
  const sections: NavSection[] = [
    {
      label: "Inbox",
      items: [
        {
          href: "/notifications",
          label: "Notifications",
          icon: Bell,
          badge: unreadCount,
          isActive: (pathname) => pathname.startsWith("/notifications"),
        },
      ],
    },
  ];

  const studentItems: NavItem[] = [];
  if (hasPermission(permissions, PERMISSIONS.consultationReadOwn)) {
    studentItems.push({
      href: "/dashboard",
      label: "Dashboard",
      icon: LayoutDashboard,
      isActive: (pathname) =>
        pathname === "/dashboard" || pathname.startsWith("/dashboard/"),
    });
  }
  if (hasPermission(permissions, PERMISSIONS.consultationBookOwn)) {
    studentItems.push({
      href: "/consultations/new",
      label: "Book consultation",
      icon: CalendarPlus,
      isActive: (pathname) => pathname.startsWith("/consultations"),
    });
  }
  if (studentItems.length > 0) {
    sections.push({ label: "Student", items: studentItems });
  }

  const tutorItems: NavItem[] = [];
  if (hasPermission(permissions, PERMISSIONS.scheduleReadOwn)) {
    tutorItems.push({
      href: "/tutor/schedule",
      label: "My schedule",
      icon: CalendarDays,
      isActive: (pathname) => pathname.startsWith("/tutor/schedule"),
    });
  }
  if (hasPermission(permissions, PERMISSIONS.availabilityManageOwn)) {
    tutorItems.push({
      href: "/tutor/availability",
      label: "Availability",
      icon: Clock,
      isActive: (pathname) => pathname.startsWith("/tutor/availability"),
    });
  }
  if (hasPermission(permissions, PERMISSIONS.leaveRequestOwn)) {
    tutorItems.push({
      href: "/tutor/leave",
      label: "Leave & cover",
      icon: CalendarClock,
      isActive: (pathname) => pathname.startsWith("/tutor/leave"),
    });
  }
  if (hasPermission(permissions, PERMISSIONS.feedbackReadTutorSummary)) {
    tutorItems.push({
      href: "/tutor/feedback",
      label: "Student feedback",
      icon: MessageSquareText,
      isActive: (pathname) => pathname.startsWith("/tutor/feedback"),
    });
  }
  if (tutorItems.length > 0) {
    sections.push({ label: "Tutor", items: tutorItems });
  }

  const operationsItems: NavItem[] = [];
  if (hasPermission(permissions, PERMISSIONS.teamScheduleRead)) {
    operationsItems.push({
      href: "/admin/schedule",
      label: "Team schedule",
      icon: CalendarDays,
      isActive: (pathname) => pathname.startsWith("/admin/schedule"),
    });
  }
  if (
    hasAnyPermission(permissions, [
      PERMISSIONS.coverManage,
      PERMISSIONS.assignmentManage,
    ])
  ) {
    operationsItems.push({
      href: "/admin/cover",
      label: "Cover queue",
      icon: Inbox,
      isActive: (pathname) => pathname.startsWith("/admin/cover"),
    });
  }
  if (hasPermission(permissions, PERMISSIONS.leaveReview)) {
    operationsItems.push({
      href: "/admin/leave",
      label: "Leave requests",
      icon: CalendarClock,
      isActive: (pathname) => pathname.startsWith("/admin/leave"),
    });
  }
  if (hasPermission(permissions, PERMISSIONS.consultationReadAll)) {
    operationsItems.push({
      href: "/admin",
      label: "All consultations",
      icon: Users,
      isActive: (pathname) => pathname === "/admin",
    });
  }
  if (
    hasAnyPermission(permissions, [
      PERMISSIONS.feedbackTriage,
      PERMISSIONS.feedbackAnalyticsRead,
    ])
  ) {
    operationsItems.push({
      href: "/admin/feedback",
      label: "Student feedback",
      icon: MessageSquareText,
      isActive: (pathname) => pathname.startsWith("/admin/feedback"),
    });
  }
  if (operationsItems.length > 0) {
    sections.push({ label: "Operations", items: operationsItems });
  }

  const adminItems: NavItem[] = [];
  if (hasPermission(permissions, PERMISSIONS.roleManage)) {
    adminItems.push({
      href: "/admin/people",
      label: "People & roles",
      icon: UserCog,
      isActive: (pathname) => pathname.startsWith("/admin/people"),
    });
  }
  if (hasPermission(permissions, PERMISSIONS.settingsManage)) {
    adminItems.push({
      href: "/admin/settings",
      label: "Settings",
      icon: Settings,
      isActive: (pathname) => pathname.startsWith("/admin/settings"),
    });
  }
  if (hasPermission(permissions, PERMISSIONS.auditRead)) {
    adminItems.push({
      href: "/admin/audit",
      label: "Audit log",
      icon: ScrollText,
      isActive: (pathname) => pathname.startsWith("/admin/audit"),
    });
  }
  if (adminItems.length > 0) {
    sections.push({ label: "Administration", items: adminItems });
  }

  return sections;
}

function SignOutSubmit() {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      variant="outline"
      size="sm"
      className="w-full justify-center border-brand-navy/15 bg-white/70 text-brand-navy hover:bg-white"
      disabled={pending}
    >
      {pending ? (
        <>
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Signing out…
        </>
      ) : (
        <>
          <LogOut className="size-4" aria-hidden="true" />
          Sign out
        </>
      )}
    </Button>
  );
}

function SidebarContent({
  email,
  roles,
  permissions,
  unreadCount,
  pathname,
  onNavigate,
}: {
  email: string | null;
  roles: UserRole[];
  permissions: string[];
  unreadCount: number;
  pathname: string;
  onNavigate?: () => void;
}) {
  const sections = getNavSections(permissions, unreadCount);
  const initial = (email?.trim().charAt(0) ?? "C").toUpperCase();

  const renderLink = (item: NavItem) => {
    const active = item.isActive(pathname);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "touch-target group flex items-center gap-3 rounded-2xl px-4 py-2.5 text-sm font-semibold transition-all duration-200 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
          active
            ? "bg-brand-navy text-white shadow-[0_12px_28px_-18px_rgba(12,49,102,0.9)]"
            : "text-brand-muted hover:bg-brand-sand/80 hover:text-brand-navy",
        )}
      >
        <Icon
          aria-hidden="true"
          className={cn(
            "size-[1.15rem] shrink-0 transition-colors",
            active
              ? "text-brand-sky"
              : "text-brand-muted/80 group-hover:text-brand-navy",
          )}
        />
        <span>{item.label}</span>
        {item.badge && item.badge > 0 ? (
          <span className="ml-auto rounded-full bg-brand-sky-soft px-2 py-0.5 text-xs leading-none font-extrabold text-brand-navy">
            {item.badge > 99 ? "99+" : item.badge}
          </span>
        ) : active ? (
          <span
            aria-hidden="true"
            className="ml-auto size-1.5 rounded-full bg-brand-sky"
          />
        ) : null}
      </Link>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-1">
        <BrandLogo />
      </div>

      <nav aria-label="Main navigation" className="mt-6 flex-1 space-y-4 overflow-y-auto">
        {sections.map((section) => (
          <div key={section.label}>
            <p className="px-4 pb-1.5 text-xs font-bold tracking-[0.14em] text-brand-muted uppercase">
              {section.label}
            </p>
            <div className="space-y-1">{section.items.map(renderLink)}</div>
          </div>
        ))}
      </nav>

      <div className="mt-5 rounded-[1.35rem] border border-brand-line/80 bg-brand-sand/55 p-3.5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-navy text-sm font-extrabold text-white"
          >
            {initial}
          </span>
          <div className="min-w-0">
            <p
              className="text-sm leading-snug font-bold [overflow-wrap:anywhere] text-brand-navy"
              title={email ?? "Signed in"}
            >
              {email ? (
                <>
                  {email.split("@")[0]}@
                  <wbr />
                  {email.split("@").slice(1).join("@")}
                </>
              ) : (
                "Signed in"
              )}
            </p>
            <span className="mt-1 flex flex-wrap gap-1">
              {roles.length > 0 ? (
                roles.map((role) => (
                  <span
                    key={role}
                    className={cn(
                      "inline-flex items-center rounded-full px-2 py-0.5 text-xs leading-none font-bold",
                      role === "admin" || role === "coordinator"
                        ? "bg-brand-navy text-white"
                        : "bg-white text-brand-navy ring-1 ring-brand-navy/10",
                    )}
                  >
                    {ROLE_LABELS[role]}
                  </span>
                ))
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-0.5 text-xs leading-none font-bold text-brand-navy ring-1 ring-brand-navy/10">
                  Member
                </span>
              )}
            </span>
          </div>
        </div>
        <form action={signOutAction} className="mt-3.5">
          <SignOutSubmit />
        </form>
      </div>
    </div>
  );
}

export function AppNav({
  email,
  roles,
  permissions,
  unreadCount = 0,
}: {
  email: string | null;
  roles: UserRole[];
  permissions: string[];
  unreadCount?: number;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-brand-line/80 bg-background px-4 py-2.5 sm:px-6 lg:hidden">
        <BrandLogo />
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              aria-label="Open navigation menu"
              className="border-brand-navy/15 bg-white text-brand-navy"
            >
              <Menu className="size-5" aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            className="w-[19rem] border-brand-line bg-background p-5 sm:max-w-[19rem]"
          >
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SheetDescription className="sr-only">
              Move between your workspaces or sign out.
            </SheetDescription>
            <SidebarContent
              email={email}
              roles={roles}
              permissions={permissions}
              unreadCount={unreadCount}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
            />
          </SheetContent>
        </Sheet>
      </header>

      <aside className="sticky top-0 hidden h-svh border-r border-brand-line/80 bg-white/75 px-5 py-6 lg:flex lg:flex-col">
        <SidebarContent
          email={email}
          roles={roles}
          permissions={permissions}
          unreadCount={unreadCount}
          pathname={pathname}
        />
      </aside>
    </>
  );
}
