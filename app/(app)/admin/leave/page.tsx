import type { Metadata } from "next";

import { AdminLeaveManager } from "@/components/schedule/admin-leave-manager";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { listLeaveRequests, listTutors } from "@/lib/operations/server";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { todayInPolicy } from "@/lib/scheduling/slots";

export const metadata: Metadata = {
  title: "Leave requests",
  description: "Review tutor leave and record approved time off.",
};

export default async function AdminLeavePage() {
  const { supabase } = await requirePermission(PERMISSIONS.leaveReview);
  const [policy, leaveRequests, tutors] = await Promise.all([
    getSchedulingPolicy(supabase, "admin/leave"),
    listLeaveRequests(supabase),
    listTutors(supabase),
  ]);

  return (
    <div className="space-y-7">
      <header className="enter-rise">
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
          Operations
        </p>
        <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
          Leave requests
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
          Approving leave automatically opens cover requests for every future
          scheduled consultation in the period. You can also record approved
          same-day sick leave directly.
        </p>
      </header>

      <AdminLeaveManager
        policy={policy}
        leaveRequests={leaveRequests}
        tutors={tutors}
        today={todayInPolicy(policy)}
      />
    </div>
  );
}
