import type { Metadata } from "next";

import { TutorLeaveManager } from "@/components/schedule/tutor-leave-manager";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { listMyTimeOff } from "@/lib/operations/server";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { todayInPolicy } from "@/lib/scheduling/slots";

export const metadata: Metadata = {
  title: "Leave & cover",
  description: "Request leave and see upcoming tutor time off.",
};

export default async function TutorLeavePage() {
  const { supabase } = await requirePermission(PERMISSIONS.leaveRequestOwn);
  const [policy, leaves] = await Promise.all([
    getSchedulingPolicy(supabase, "tutor/leave"),
    listMyTimeOff(supabase),
  ]);

  return (
    <div className="space-y-7">
      <header className="enter-rise">
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-lime" />
          Tutor workspace
        </p>
        <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
          Leave & cover
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
          Request time off or ask operations to cover a single session from your
          schedule. Approved leave automatically flags every affected upcoming
          consultation for cover — students are never silently cancelled.
        </p>
      </header>

      <TutorLeaveManager
        policy={policy}
        leaves={leaves}
        today={todayInPolicy(policy)}
        nowIso={new Date().toISOString()}
      />
    </div>
  );
}
