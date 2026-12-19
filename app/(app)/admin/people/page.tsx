import type { Metadata } from "next";

import { PeopleManager } from "@/components/admin/people-manager";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getPeopleData } from "@/lib/operations/server";

export const metadata: Metadata = {
  title: "People & roles",
  description: "Manage application roles, display names and tutor activation.",
};

export default async function PeoplePage() {
  const { supabase } = await requirePermission(PERMISSIONS.roleManage);
  const data = await getPeopleData(supabase);

  return (
    <div className="space-y-7">
      <header className="enter-rise">
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
          Administration
        </p>
        <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.06em] text-brand-navy sm:text-[2.6rem]">
          People & roles
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
          Roles are additive permission bundles: a student can also become a
          tutor, and a tutor can be promoted to coordinator or admin without
          creating a new account. Deactivating a tutor blocks new assignments
          and flags their future sessions for cover. The last admin cannot be
          removed.
        </p>
      </header>

      <PeopleManager data={data} />
    </div>
  );
}
