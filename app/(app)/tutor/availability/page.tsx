import type { Metadata } from "next";

import { AvailabilityEditor } from "@/components/schedule/availability-editor";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getMyAvailability } from "@/lib/operations/server";
import { getSchedulingPolicy } from "@/lib/scheduling/server";

export const metadata: Metadata = {
  title: "Availability",
  description: "Manage your recurring weekly tutoring availability.",
};

export default async function TutorAvailabilityPage() {
  const { supabase } = await requirePermission(PERMISSIONS.availabilityManageOwn);
  const [policy, availability] = await Promise.all([
    getSchedulingPolicy(supabase, "tutor/availability"),
    getMyAvailability(supabase),
  ]);

  return (
    <div className="space-y-7">
      <header className="enter-rise">
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-lime" />
          Tutor workspace
        </p>
        <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
          Weekly availability
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
          These recurring windows decide which times students can book with you
          and where operations can assign cover. Organisation opening hours still
          apply on top.
        </p>
      </header>

      <AvailabilityEditor initial={availability} timeZone={policy.timeZone} />
    </div>
  );
}
