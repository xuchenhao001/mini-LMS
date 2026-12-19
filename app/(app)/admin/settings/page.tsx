import type { Metadata } from "next";

import { SettingsForm } from "@/components/admin/settings-form";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getSchedulingPolicy } from "@/lib/scheduling/server";

export const metadata: Metadata = {
  title: "Scheduling settings",
  description: "Manage the organisation booking policy.",
};

export default async function SettingsPage() {
  const { supabase } = await requirePermission(PERMISSIONS.settingsManage);
  const policy = await getSchedulingPolicy(supabase, "admin/settings");

  return (
    <div className="space-y-7">
      <header className="enter-rise">
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
          Administration
        </p>
        <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
          Scheduling settings
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
          The organisation policy sets opening hours, notice, horizon and
          durations. It applies on top of each tutor&apos;s weekly availability.
          Every change is written to the audit log.
        </p>
      </header>

      <SettingsForm policy={policy} />
    </div>
  );
}
