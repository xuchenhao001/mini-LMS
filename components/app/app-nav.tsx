"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";
import {
  CalendarPlus,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  ShieldCheck,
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
import { ROLE_LABELS } from "@/lib/consultations/presentation";
import type { UserRole } from "@/lib/consultations/types";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
};

function getNavItems(role: UserRole): NavItem[] {
  const items: NavItem[] = [
    {
      href: "/dashboard",
      label: "Dashboard",
      icon: LayoutDashboard,
      isActive: (pathname) =>
        pathname === "/dashboard" || pathname.startsWith("/dashboard/"),
    },
    {
      href: "/consultations/new",
      label: "Book consultation",
      icon: CalendarPlus,
      isActive: (pathname) => pathname.startsWith("/consultations"),
    },
  ];

  if (role === "admin") {
    items.push({
      href: "/admin",
      label: "All consultations",
      icon: ShieldCheck,
      isActive: (pathname) => pathname === "/admin" || pathname.startsWith("/admin/"),
    });
  }

  return items;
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
  role,
  pathname,
  onNavigate,
}: {
  email: string | null;
  role: UserRole;
  pathname: string;
  onNavigate?: () => void;
}) {
  const items = getNavItems(role);
  const mainItems = items.filter((item) => item.href !== "/admin");
  const adminItems = items.filter((item) => item.href === "/admin");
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
          "group flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-all duration-200 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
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
              ? "text-brand-lime"
              : "text-brand-muted/80 group-hover:text-brand-navy",
          )}
        />
        <span>{item.label}</span>
        {active ? (
          <span
            aria-hidden="true"
            className="ml-auto size-1.5 rounded-full bg-brand-lime"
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

      <nav aria-label="Main navigation" className="mt-7 flex-1 space-y-1.5 overflow-y-auto">
        <p className="px-4 pb-2 text-[0.68rem] font-bold tracking-[0.14em] text-brand-muted uppercase">
          Workspace
        </p>
        {mainItems.map(renderLink)}

        {adminItems.length > 0 ? (
          <div className="pt-4">
            <p className="px-4 pb-2 text-[0.68rem] font-bold tracking-[0.14em] text-brand-muted uppercase">
              Administration
            </p>
            {adminItems.map(renderLink)}
          </div>
        ) : null}
      </nav>

      <div className="mt-5 rounded-[1.35rem] border border-brand-line/80 bg-brand-sand/55 p-3.5">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-navy text-sm font-extrabold text-brand-lime"
          >
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-brand-navy" title={email ?? "Signed in"}>
              {email ?? "Signed in"}
            </p>
            <span
              className={cn(
                "mt-1 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[0.68rem] leading-none font-bold",
                role === "admin"
                  ? "bg-brand-navy text-brand-lime"
                  : "bg-white text-brand-navy ring-1 ring-brand-navy/10",
              )}
            >
              {ROLE_LABELS[role]}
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
  role,
}: {
  email: string | null;
  role: UserRole;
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
              {role === "admin"
                ? "Move between your dashboard, booking form and all consultations, or sign out."
                : "Move between your dashboard and booking form, or sign out."}
            </SheetDescription>
            <SidebarContent
              email={email}
              role={role}
              pathname={pathname}
              onNavigate={() => setMobileOpen(false)}
            />
          </SheetContent>
        </Sheet>
      </header>

      <aside className="sticky top-0 hidden h-svh border-r border-brand-line/80 bg-white/75 px-5 py-6 lg:flex lg:flex-col">
        <SidebarContent email={email} role={role} pathname={pathname} />
      </aside>
    </>
  );
}
