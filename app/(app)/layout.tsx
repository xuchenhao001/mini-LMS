import { AppNav } from "@/components/app/app-nav";
import { requireProfile } from "@/lib/auth/session";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { supabase, profile, user, roles, permissions } = await requireProfile();

  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);

  return (
    <div className="min-h-svh bg-background lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-brand-lime focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-brand-navy focus:ring-2 focus:ring-brand-navy"
      >
        Skip to main content
      </a>
      <AppNav
        email={user.email}
        roles={roles}
        permissions={permissions}
        unreadCount={count ?? 0}
      />
      <div className="workspace-frame flex min-w-0 flex-col">
        <main
          id="main-content"
          className="flex-1 px-4 pt-6 pb-14 sm:px-6 lg:px-10 lg:pt-10 lg:pb-16"
        >
          <div className="workspace-shell mx-auto w-full max-w-5xl">{children}</div>
        </main>
        <footer className="px-4 pb-6 text-xs font-medium text-brand-muted sm:px-6 lg:px-10">
          <div className="workspace-footer mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 border-t border-brand-line/70 pt-5">
            <span>Contour Learning Hub · Consultation management</span>
            {profile.display_name ? <span>{profile.display_name}</span> : null}
          </div>
        </footer>
      </div>
    </div>
  );
}
