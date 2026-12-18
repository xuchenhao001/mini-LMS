import { AppNav } from "@/components/app/app-nav";
import { requireProfile } from "@/lib/auth/session";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile, user } = await requireProfile();

  return (
    <div className="min-h-svh bg-background lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-brand-lime focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-brand-navy focus:ring-2 focus:ring-brand-navy"
      >
        Skip to main content
      </a>
      <AppNav email={user.email} role={profile.role} />
      <div className="flex min-w-0 flex-col">
        <main
          id="main-content"
          className="flex-1 px-4 pt-6 pb-14 sm:px-6 lg:px-10 lg:pt-10 lg:pb-16"
        >
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>
        <footer className="px-4 pb-6 text-xs font-medium text-brand-muted sm:px-6 lg:px-10">
          <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 border-t border-brand-line/70 pt-5">
            <span>Contour Learning Hub · Consultation management</span>
            <span>Next.js + Supabase</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
